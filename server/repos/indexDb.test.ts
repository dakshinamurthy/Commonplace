import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { IndexDb, type NewChunk } from './indexDb.ts'
import { retrieve } from './retrieve.ts'

// A real DuckDB file with the real `fts` extension (downloaded once into ~/.duckdb; needs the
// network the first time, design Q-2).
const opened: IndexDb[] = []
async function newDb(): Promise<IndexDb> {
  const db = new IndexDb(join(await mkdtemp(join(tmpdir(), 'repo-index-')), 'repos', 'index.duckdb'))
  opened.push(db)
  return db
}
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.close()))
})

const chunk = (file: string, text: string, startLine = 1): NewChunk => ({ file, startLine, endLine: startLine + text.split('\n').length - 1, kind: 'lines', symbol: null, language: 'text', text, calls: [] })
const PULLED = new Date('2026-12-05T10:00:00.000Z')

// A followed repo of the given size, and the job that may write its chunks.
async function claimed(db: IndexDb, id: string, sizeBytes: number) {
  const generation = (await db.claim(id, PULLED))!
  await db.sized({ id, generation }, sizeBytes)
}
async function current(db: IndexDb, id: string) {
  const [row] = await db.read('SELECT generation FROM repo WHERE id = ?', [id])
  return { id, generation: Number(row?.generation) }
}

describe('IndexDb', () => {
  // Security F-6: signed extensions only, then no file access and the settings locked.
  it('loads fts under the F-6 settings and locks them', async () => {
    const db = await newDb()
    const [settings] = await db.read(
      "SELECT current_setting('allow_unsigned_extensions') AS unsigned, current_setting('allow_community_extensions') AS community, current_setting('enable_external_access') AS external, current_setting('lock_configuration') AS locked",
    )
    expect(settings).toEqual({ unsigned: false, community: false, external: false, locked: true })
    await expect(db.read('SET allow_unsigned_extensions = true')).rejects.toThrow(/Cannot change configuration/)
  })

  it('has the repo, chunk and chunk_call tables', async () => {
    const db = await newDb()
    const tables = await db.read("SELECT table_name AS name FROM information_schema.tables ORDER BY table_name")
    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(['chunk', 'chunk_call', 'repo']))
  })

  // TC-050 / GD-011: chunks written in one transaction, the FTS index rebuilt, then ready.
  it('writes a repo’s chunks, rebuilds the full-text index and marks the repo ready', async () => {
    const db = await newDb()
    await claimed(db, 'octo/kit', 1234)
    expect(await db.get('octo/kit')).toEqual({ id: 'octo/kit', pulledAt: '2026-12-05T10:00:00.000Z', sizeBytes: 1234, status: 'indexing', files: 0, chunks: 0, error: null })
    await db.writeChunks(await current(db, 'octo/kit'), 2, [chunk('src/retry.ts', 'export function withRetry() {}'), chunk('README.md', '# kit')])
    expect(await db.get('octo/kit')).toMatchObject({ status: 'ready', files: 2, chunks: 2 })
    expect((await retrieve(db, 'octo/kit', 'retry')).map((c) => c.file)).toEqual(['src/retry.ts'])
  })

  // Design data model: the names each chunk calls land in chunk_call, and go with the repo's chunks.
  it('stores the names each chunk calls and replaces them on a rewrite', async () => {
    const db = await newDb()
    await claimed(db, 'octo/kit', 1)
    await db.writeChunks(await current(db, 'octo/kit'), 1, [{ ...chunk('a.ts', 'function a() { b(); c() }'), kind: 'function', symbol: 'a', calls: ['b', 'c'] }])
    const calls = () => db.read('SELECT c.symbol, k.name FROM chunk_call k JOIN chunk c ON c.id = k.chunk_id ORDER BY k.name')
    expect(await calls()).toEqual([{ symbol: 'a', name: 'b' }, { symbol: 'a', name: 'c' }])
    await db.writeChunks(await current(db, 'octo/kit'), 1, [chunk('a.ts', 'nothing')])
    expect(await calls()).toEqual([])
  })

  it('keeps the earlier chunks when a write fails part-way', async () => {
    const db = await newDb()
    await claimed(db, 'octo/kit', 1)
    await db.writeChunks(await current(db, 'octo/kit'), 1, [chunk('a.txt', 'alpha')])
    const broken = { ...chunk('b.txt', 'beta'), text: null as unknown as string } // NOT NULL fails mid-transaction
    await expect(db.writeChunks(await current(db, 'octo/kit'), 2, [chunk('c.txt', 'gamma'), broken])).rejects.toThrow()
    const files = await db.read("SELECT file FROM chunk WHERE repo_id = 'octo/kit'")
    expect(files).toEqual([{ file: 'a.txt' }])
  })

  // Security F-14 / GD-009: one repo's question never sees another's chunks; text is a parameter.
  it('searches only the asked repo, by BM25, with the question bound as a parameter', async () => {
    const db = await newDb()
    for (const id of ['a/one', 'b/two']) {
      await claimed(db, id, 1)
      await db.writeChunks(await current(db, id), 1, [chunk(`${id}.ts`, 'function withRetry() { retry retry }'), chunk(`${id}-other.ts`, 'retry once, then timeouts')])
    }
    const found = await retrieve(db, 'a/one', "retry'); DROP TABLE chunk;--")
    expect(found.map((c) => c.file)).toEqual(['a/one.ts', 'a/one-other.ts'])
    expect(found[0]).toMatchObject({ startLine: 1, endLine: 1, kind: 'lines', text: 'function withRetry() { retry retry }' })
    expect(typeof found[0]?.id).toBe('number')
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 4 }])
  })

  it('removes a repo with its chunks', async () => {
    const db = await newDb()
    await claimed(db, 'a/one', 1)
    await db.writeChunks(await current(db, 'a/one'), 1, [chunk('a.ts', 'x')])
    await db.remove('a/one')
    expect(await db.list()).toEqual([])
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 0 }])
  })
})
