import { type ChildProcess, spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import type { DuckDBConnection } from '@duckdb/node-api'
import { afterEach, describe, expect, it } from 'vitest'
import { IndexDb, loadFts } from './indexDb.ts'
import { indexRepo } from './indexer.ts'
import { route } from './routes.ts'
import { RepoStore } from './store.ts'

// T-008 / R-014 / GD-017: indexing that fails or is cut short says why, and Refresh recovers it.
const opened: IndexDb[] = []
const children: ChildProcess[] = []
afterEach(async () => {
  for (const child of children.splice(0)) child.kill()
  await Promise.all(opened.splice(0).map((db) => db.close()))
})

async function indexPath(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), 'repo-failures-')), 'repos', 'index.duckdb')
}

function newDb(path: string, load?: (connection: DuckDBConnection) => Promise<void>): IndexDb {
  const db = new IndexDb(path, load)
  opened.push(db)
  return db
}

async function repoFolder(files: Record<string, string> = { 'src/retry.ts': 'export function withRetry() {}\n' }): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'repo-copy-'))
  for (const [name, text] of Object.entries(files)) {
    await mkdir(join(folder, name, '..'), { recursive: true })
    await writeFile(join(folder, name), text)
  }
  return folder
}

const PULLED = new Date('2026-12-05T10:00:00.000Z')

describe('failed and interrupted indexing', () => {
  // TC-026 / design D-13: nothing resumes on its own; the card says to press Refresh.
  it('marks a repo left indexing as failed interrupted when the helper starts, and leaves ready ones alone', async () => {
    const path = await indexPath()
    const before = newDb(path)
    await before.claim('octo/left', PULLED)
    const ready = { id: 'octo/done', generation: (await before.claim('octo/done', PULLED))! }
    await before.writeChunks(ready, 1, [])
    await before.close()

    const after = newDb(path)
    expect(await after.get('octo/left')).toMatchObject({ status: 'failed', error: 'interrupted' })
    expect(await after.get('octo/done')).toMatchObject({ status: 'ready', error: null })
  })

  it('does not mark the job of a later open interrupted', async () => {
    const db = newDb(await indexPath())
    await db.list() // the helper's start, then a follow
    await db.claim('octo/new', PULLED)
    await db.close()
    expect(await db.get('octo/new')).toMatchObject({ status: 'indexing' })
  })

  // Indexer throws (here: a file it may not read) → failed `failed`.
  it('marks a repo failed when the indexer throws', async () => {
    const db = newDb(await indexPath())
    const folder = await repoFolder()
    await chmod(join(folder, 'src', 'retry.ts'), 0o000)
    const job = { id: 'octo/broken', generation: (await db.claim('octo/broken', PULLED))! }
    await indexRepo(db, job, folder, new AbortController().signal)
    expect(await db.get('octo/broken')).toMatchObject({ status: 'failed', error: 'failed', chunks: 0 })
  })

  // TC-027: fts won't load → failed `fts-unavailable`, no fallback search; Refresh tries again.
  it('marks a repo failed fts-unavailable when fts cannot load, and indexes it once fts loads', async () => {
    let online = false
    const db = newDb(await indexPath(), (connection) => (online ? loadFts(connection) : Promise.reject(new Error('offline'))))
    const folder = await repoFolder()
    const first = { id: 'octo/kit', generation: (await db.claim('octo/kit', PULLED))! }
    await indexRepo(db, first, folder, new AbortController().signal)
    expect(await db.get('octo/kit')).toMatchObject({ status: 'failed', error: 'fts-unavailable', chunks: 0 })

    online = true
    const again = { id: 'octo/kit', generation: (await db.restart('octo/kit', PULLED))! }
    await indexRepo(db, again, folder, new AbortController().signal)
    expect(await db.get('octo/kit')).toMatchObject({ status: 'ready', error: null, chunks: 1 })
  })
})

// TC-025 / design D-16: DuckDB lets one process write the file; another Commonplace holding it
// gets 503 `index-busy`, and the next request after it lets go works.
describe('index file held by another process', () => {
  function holdIndex(path: string): Promise<ChildProcess> {
    const script = `import('@duckdb/node-api').then(async ({ DuckDBInstance }) => { await DuckDBInstance.create(process.argv[1]); console.log('held'); setInterval(() => {}, 1000) })`
    const child = spawn(process.execPath, ['-e', script, path], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'inherit'] })
    children.push(child)
    return new Promise((resolve, reject) => {
      child.stdout?.once('data', () => resolve(child))
      child.once('exit', (code) => reject(new Error(`holder exited ${code}`)))
    })
  }

  const get = () => Object.assign(new PassThrough().end(''), { method: 'GET' }) as unknown as IncomingMessage

  it('answers 503 index-busy, then lists once the file is free', async () => {
    const path = await indexPath()
    await mkdir(join(path, '..'), { recursive: true })
    const holder = await holdIndex(path)
    const db = newDb(path)
    const store = new RepoStore(join(path, '..', '..'), async () => '', db)
    const helper = { claude: async () => '', store, db, asking: new Set<string>() }
    expect(await route(get(), '', helper)).toEqual([503, { error: 'index-busy' }])

    const exited = new Promise((resolve) => holder.once('exit', resolve))
    holder.kill()
    await exited
    expect(await route(get(), '', helper)).toEqual([200, []])
  })
})
