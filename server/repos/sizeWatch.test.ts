import { mkdir, mkdtemp, open, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Git } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { FollowRefused, MAX_BYTES, MAX_FILES, RepoStore } from './store.ts'
import { folderUsage } from './sizeWatch.ts'

// TC-SEC-002 (security F-2, design D-9): the clone or fetch is watched while git runs and git is
// stopped past 200 MB or ~100k files; TC-SEC-007: the exact git argv. Stand-in gits grow the folder
// a step at a time until their signal aborts, as a real git would be killed.
const MB = 1024 * 1024
const KIT = parseRepoName('octo-labs/httpkit')!
const OLD_COMMIT = 'a'.repeat(40)

const stores: RepoStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Grows one sparse file by `step` bytes every 200 ms up to `upTo`; returns how far it got.
async function growFile(path: string, step: number, upTo: number, signal?: AbortSignal): Promise<number> {
  const file = await open(path, 'w')
  let size = 0
  try {
    while (size < upTo && !signal?.aborted) {
      size += step
      await file.truncate(size)
      await pause(200)
    }
  } finally {
    await file.close()
  }
  return size
}

async function setUp(clone: (into: string, signal?: AbortSignal) => Promise<void>, onReset?: (folder: string, to: string) => Promise<void>) {
  const home = await mkdtemp(join(tmpdir(), 'repo-size-'))
  const gitCalls: string[][] = []
  const git: Git = async (args, signal) => {
    gitCalls.push(args)
    if (signal?.aborted) throw new Error('killed')
    if (args[0] === 'clone') await clone(args.at(-1) ?? '', signal)
    if (args.includes('rev-parse')) return `${OLD_COMMIT}\n`
    if (args.includes('reset')) await onReset?.(args[args.indexOf('-C') + 1] ?? '', args.at(-2) ?? '')
    if (signal?.aborted) throw new Error('killed')
    return ''
  }
  const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
  const store = new RepoStore(home, git, db)
  stores.push(store)
  return { home, store, gitCalls }
}

const tinyRepo = async (into: string) => {
  await mkdir(into, { recursive: true })
  await writeFile(join(into, 'README.md'), '# httpkit\n')
}

async function leftovers(home: string): Promise<string[]> {
  return (await readdir(join(home, 'repos'))).filter((name) => name.startsWith('.incoming'))
}

describe('size watch while git runs', () => {
  it('kills a clone growing past 200 MB and removes the scratch folder (413 too-big)', { timeout: 20_000 }, async () => {
    let grew = 0
    const { home, store } = await setUp(async (into, signal) => {
      await mkdir(into, { recursive: true })
      grew = await growFile(join(into, 'bomb.bin'), 10 * MB, 300 * MB, signal) // 300 MB over 6 s
    })
    const refused = await store.follow(KIT).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(FollowRefused)
    expect(refused).toMatchObject({ problem: 'too-big' })
    expect((refused as FollowRefused).sizeBytes).toBeGreaterThan(MAX_BYTES)
    expect(grew).toBeLessThan(300 * MB) // stopped part-way, not after the clone finished
    expect(await leftovers(home)).toEqual([])
    expect(await store.view(KIT)).toBeUndefined()
  })

  it('kills a clone making over ~100k files (413 too-many-files)', { timeout: 120_000 }, async () => {
    let made = 0
    const { home, store } = await setUp(async (into, signal) => {
      await mkdir(join(into, 'many'), { recursive: true })
      while (made < 2 * MAX_FILES && !signal?.aborted) {
        await Promise.all(Array.from({ length: 1000 }, (_, n) => writeFile(join(into, 'many', `f${made + n}`), '')))
        made += 1000
        // Paced like a real clone (~20k files/s), so the once-a-second watch can see it grow;
        // unpaced, a fast CI disk wrote all 200k before the first count finished.
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    })
    await expect(store.follow(KIT)).rejects.toMatchObject({ problem: 'too-many-files' })
    expect(made).toBeLessThan(2 * MAX_FILES)
    expect(await leftovers(home)).toEqual([])
  })

  it('refuses a refresh that grows past 200 MB and resets to the old commit', async () => {
    const { store, gitCalls } = await setUp(tinyRepo, async (folder, to) => {
      if (to === 'FETCH_HEAD') await growFile(join(folder, 'bomb.bin'), 50 * MB, 250 * MB)
      else await rm(join(folder, 'bomb.bin'), { force: true })
    })
    await store.follow(KIT)
    await store.indexed(KIT)
    await expect(store.refresh(KIT)).rejects.toMatchObject({ problem: 'too-big' })
    const folder = store.folder(KIT)
    const inFolder = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null', '-C', folder]
    expect(gitCalls.slice(-3)).toEqual([
      [...inFolder, 'reset', '--hard', OLD_COMMIT, '--'],
      [...inFolder, 'reflog', 'expire', '--expire=now', '--all'], // review #3: what the fetch brought goes
      [...inFolder, 'gc', '--prune=now', '--quiet'],
    ])
    expect(await readdir(folder)).toEqual(['README.md'])
    expect(await readFile(join(folder, 'README.md'), 'utf8')).toBe('# httpkit\n')
    expect(await store.view(KIT)).toMatchObject({ status: 'ready' })
  })
})

describe('git argv (TC-SEC-007)', () => {
  it('puts -- before the URL and every path, with hooks and symlinks off', async () => {
    const { store, gitCalls } = await setUp(tinyRepo)
    await store.follow(KIT)
    await store.indexed(KIT)
    await store.refresh(KIT)
    await store.indexed(KIT)
    const safe = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null']
    const folder = store.folder(KIT)
    const [clone, revParse, fetch, reset] = gitCalls
    expect(clone).toEqual(['clone', '--depth', '1', '--single-branch', '--no-tags', ...safe, '--', 'https://github.com/octo-labs/httpkit.git', expect.stringMatching(/\.incoming-/)])
    expect(revParse).toEqual([...safe, '-C', folder, 'rev-parse', '--verify', 'HEAD'])
    expect(fetch).toEqual([...safe, '-C', folder, 'fetch', '--depth', '1', '--no-tags', '--', 'origin', 'HEAD'])
    expect(reset).toEqual([...safe, '-C', folder, 'reset', '--hard', 'FETCH_HEAD', '--'])
  })
})

describe('folderUsage', () => {
  it('counts disk blocks and files without following links, and a missing folder as empty', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'usage-'))
    await mkdir(join(folder, 'a'))
    await writeFile(join(folder, 'a', 'x.txt'), 'x'.repeat(10_000))
    expect(await folderUsage(join(folder, 'missing'))).toEqual({ bytes: 0, files: 0 })
    const usage = await folderUsage(folder)
    expect(usage.files).toBe(2) // the folder and the file
    expect(usage.bytes).toBeGreaterThanOrEqual(10_000)
  })
})
