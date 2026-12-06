import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, open, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Git } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { folderUsage } from './sizeWatch.ts'
import { FollowRefused, MAX_BYTES, RepoStore } from './store.ts'

// Review #3: a refused or killed Refresh must not leave what it fetched in .git, or every later
// Refresh of that repo measures the leftovers and is refused too-big for good. Real git runs on a
// repo made here in a temp folder (never a followed repo's code); only the clone URL is swapped for
// that local origin, as the app's own git refuses file://.
const run = promisify(execFile)
const KIT = parseRepoName('octo-labs/httpkit')!
const MB = 1024 * 1024
const NO_USER_CONFIG = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

const stores: RepoStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

async function realGit(args: string[], cwd?: string): Promise<string> {
  return (await run('git', args, { cwd, env: NO_USER_CONFIG, maxBuffer: 16 * MB })).stdout
}

async function commitFile(origin: string, name: string, bytes: number): Promise<void> {
  await writeFile(join(origin, name), randomBytes(bytes)) // random, so git can't shrink it
  await realGit(['add', '--', name], origin)
  await realGit(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', name], origin)
}

// The fetch a size watch kills leaves its half-received pack behind: a sparse tmp_pack past the limit.
async function setUp() {
  const home = await mkdtemp(join(tmpdir(), 'repo-cleanup-'))
  const origin = join(home, 'origin')
  await realGit(['init', '-q', origin])
  await commitFile(origin, 'README.md', 1024)
  let killNextFetch = false
  const git: Git = async (args) => {
    if (args[0] === 'clone') return realGit(['clone', '-q', '--depth', '1', `file://${origin}`, args.at(-1) ?? ''])
    const printed = await realGit(args)
    if (!args.includes('fetch') || !killNextFetch) return printed
    killNextFetch = false
    const pack = await open(join(args[args.indexOf('-C') + 1] ?? '', '.git', 'objects', 'pack', 'tmp_pack_killed'), 'w')
    await pack.truncate(MAX_BYTES + MB)
    await pack.close()
    return printed
  }
  const store = new RepoStore(home, git, new IndexDb(join(home, 'repos', 'index.duckdb')))
  stores.push(store)
  await store.follow(KIT)
  await store.indexed(KIT)
  return { origin, store, killFetch: () => (killNextFetch = true) }
}

describe('a refused Refresh', () => {
  it('prunes what the fetch brought, so the next Refresh is not refused too-big', async () => {
    const { origin, store, killFetch } = await setUp()
    const before = await folderUsage(join(store.folder(KIT), '.git'))
    await commitFile(origin, 'big.bin', 4 * MB)

    killFetch()
    await expect(store.refresh(KIT)).rejects.toEqual(new FollowRefused('too-big', expect.any(Number) as number))
    await store.indexed(KIT)
    const gitFolder = join(store.folder(KIT), '.git')
    expect(await readdir(join(gitFolder, 'objects', 'pack'))).not.toContain('tmp_pack_killed')
    expect((await folderUsage(gitFolder)).bytes).toBeLessThan(before.bytes + MB) // the 4 MB fetched is gone too

    await expect(store.refresh(KIT)).resolves.toMatchObject({ status: 'indexing' })
    await store.indexed(KIT)
  }, 30_000)
})
