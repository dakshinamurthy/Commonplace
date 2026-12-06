import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { type DuckDBConnection, DuckDBInstance, type DuckDBPreparedStatement, type DuckDBValue } from '@duckdb/node-api'

// The chunk index of every followed repo, in its own DuckDB file (ADR 0012, design D-2):
// ~/.commonplace/repos/index.duckdb, beside the clones. It is opened on first use, never when the
// module loads, so `vitest` and `vite build` don't create it (TC-033, security F-5).
export type RepoStatus = 'indexing' | 'ready' | 'failed'

export interface RepoView {
  id: string // owner/name
  pulledAt: string // ISO time
  sizeBytes: number
  status: RepoStatus
  files: number
  chunks: number
  error: string | null
}

export interface NewChunk {
  file: string // relative to the repo root, `/`-separated
  startLine: number // 1-based, inclusive
  endLine: number
  kind: 'function' | 'method' | 'class' | 'section' | 'lines'
  symbol: string | null
  language: string
  text: string
  calls: string[] // names this chunk calls, stored in chunk_call (design D-7)
}

export interface Chunk extends Omit<NewChunk, 'calls'> {
  id: number
}

export type Row = Record<string, unknown>

const SCHEMA = `
CREATE SEQUENCE IF NOT EXISTS chunk_id;
CREATE TABLE IF NOT EXISTS repo (
  id VARCHAR PRIMARY KEY, status VARCHAR NOT NULL, pulled_at TIMESTAMP NOT NULL, size_bytes BIGINT NOT NULL,
  files INTEGER NOT NULL DEFAULT 0, chunks INTEGER NOT NULL DEFAULT 0, error VARCHAR);
CREATE TABLE IF NOT EXISTS chunk (
  id BIGINT PRIMARY KEY DEFAULT nextval('chunk_id'), repo_id VARCHAR NOT NULL, file VARCHAR NOT NULL,
  start_line INTEGER NOT NULL, end_line INTEGER NOT NULL, kind VARCHAR NOT NULL, symbol VARCHAR,
  language VARCHAR NOT NULL, text VARCHAR NOT NULL);
CREATE TABLE IF NOT EXISTS chunk_call (chunk_id BIGINT NOT NULL, name VARCHAR NOT NULL);
ALTER TABLE repo ADD COLUMN IF NOT EXISTS generation INTEGER DEFAULT 1;
`

// One index job: the repo and the generation it was claimed with. Every Follow and Refresh bumps the
// generation, so a job's writes land only while its claim is still the current one (security F-5).
export interface Job {
  id: string
  generation: number
}

// Security F-6: only signed extensions from DuckDB's own repository. Autoloading is off too, so no
// query can pull in an extension this file didn't ask for.
const EXTENSION_SETTINGS = {
  allow_unsigned_extensions: 'false',
  allow_community_extensions: 'false',
  autoinstall_known_extensions: 'false',
  autoload_known_extensions: 'false',
}

const VIEW_COLUMNS = `id, status, strftime(pulled_at, '%Y-%m-%dT%H:%M:%S.%gZ') AS "pulledAt", CAST(size_bytes AS DOUBLE) AS "sizeBytes", files, chunks, error`
const INSERT_CHUNK = 'INSERT INTO chunk (repo_id, file, start_line, end_line, kind, symbol, language, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id'
const INSERT_CALL = 'INSERT INTO chunk_call (chunk_id, name) VALUES (?, ?)'

export class IndexDb {
  private readonly path: string
  private connection?: Promise<DuckDBConnection>
  private queue: Promise<unknown> = Promise.resolve()

  constructor(path: string) {
    this.path = path
  }

  list(): Promise<RepoView[]> {
    return this.read(`SELECT ${VIEW_COLUMNS} FROM repo ORDER BY pulled_at DESC, id`) as Promise<unknown> as Promise<RepoView[]>
  }

  async get(id: string): Promise<RepoView | undefined> {
    return (await this.read(`SELECT ${VIEW_COLUMNS} FROM repo WHERE id = ?`, [id]))[0] as RepoView | undefined
  }

  // Follow: one atomic insert claims the name, so of two Follows at once only one gets a generation.
  async claim(id: string, pulledAt: Date): Promise<number | undefined> {
    const sql = `INSERT OR IGNORE INTO repo (id, status, pulled_at, size_bytes, generation) VALUES (?, 'indexing', ?::TIMESTAMP, 0, 1) RETURNING generation`
    return this.generationOf(sql, [id, utcText(pulledAt)])
  }

  // Refresh: marks the repo indexing under a new generation, unless it is indexing already (or gone).
  async restart(id: string, pulledAt: Date): Promise<number | undefined> {
    const sql = `UPDATE repo SET status = 'indexing', pulled_at = ?::TIMESTAMP, error = NULL, generation = generation + 1 WHERE id = ? AND status <> 'indexing' RETURNING generation`
    return this.generationOf(sql, [utcText(pulledAt), id])
  }

  sized(job: Job, sizeBytes: number): Promise<boolean> {
    return this.ifCurrent(job, (c) => c.run('UPDATE repo SET size_bytes = ? WHERE id = ?', [sizeBytes, job.id]))
  }

  // Replaces a repo's chunks in one transaction, rebuilds the full-text index, and only then marks
  // the repo ready, so a question never searches a half-written or unindexed repo. Nothing is
  // written when the job's claim is no longer current (Unfollow, or a newer Refresh).
  writeChunks(job: Job, files: number, chunks: NewChunk[]): Promise<boolean> {
    return this.ifCurrent(job, async (c) => {
      await inTransaction(c, async () => {
        await deleteChunks(c, job.id)
        await insertChunks(c, job.id, chunks)
      })
      await c.run("PRAGMA create_fts_index('chunk', 'id', 'text', 'symbol', 'file', overwrite = 1)")
      await c.run(`UPDATE repo SET status = 'ready', files = ?, chunks = ?, error = NULL WHERE id = ?`, [files, chunks.length, job.id])
    })
  }

  // Ends a job that wrote no chunks: failed, or (a Refresh whose fetch failed) back as it was.
  settle(job: Job, status: RepoStatus, error: string | null): Promise<boolean> {
    return this.ifCurrent(job, (c) => c.run('UPDATE repo SET status = ?, error = ? WHERE id = ?', [status, error, job.id]))
  }

  // Unfollow, or a Follow whose clone failed (then only while its own claim is current).
  async remove(id: string, generation?: number): Promise<void> {
    const removeAll = (c: DuckDBConnection) =>
      inTransaction(c, async () => {
        await deleteChunks(c, id)
        await c.run('DELETE FROM repo WHERE id = ?', [id])
      })
    if (generation === undefined) await this.alone(removeAll)
    else await this.ifCurrent({ id, generation }, removeAll)
  }

  // Rows of one read-only query, every value bound as a parameter (security F-14).
  read(sql: string, values: DuckDBValue[] = []): Promise<Row[]> {
    return this.alone(async (c) => (await c.runAndReadAll(sql, values)).getRowObjectsJson() as Row[])
  }

  async close(): Promise<void> {
    const opened = this.connection
    this.connection = undefined
    if (opened) (await opened).closeSync()
  }

  // The check and the work share one turn of the queue, so no other statement slips between them.
  private ifCurrent(job: Job, work: (connection: DuckDBConnection) => Promise<unknown>): Promise<boolean> {
    return this.alone(async (c) => {
      const rows = (await c.runAndReadAll('SELECT 1 FROM repo WHERE id = ? AND generation = ?', [job.id, job.generation])).getRows()
      if (rows.length === 0) return false
      await work(c)
      return true
    })
  }

  private async generationOf(sql: string, values: DuckDBValue[]): Promise<number | undefined> {
    const rows = await this.alone(async (c) => (await c.runAndReadAll(sql, values)).getRows())
    const generation = rows[0]?.[0]
    return generation === undefined ? undefined : Number(generation)
  }

  // One connection, one statement sequence at a time: a transaction never interleaves with another
  // request's statements (the pattern of server/store/database.ts).
  private alone<T>(work: (connection: DuckDBConnection) => Promise<T>): Promise<T> {
    this.connection ??= open(this.path)
    const opened = this.connection
    const run = this.queue.then(async () => work(await opened))
    this.queue = run.catch(() => undefined) // the caller sees the failure; the queue moves on
    return run
  }
}

async function open(path: string): Promise<DuckDBConnection> {
  await mkdir(dirname(path), { recursive: true })
  const instance = await DuckDBInstance.create(path, EXTENSION_SETTINGS)
  const connection = await instance.connect()
  await loadFts(connection)
  // From here on no statement can read or write any other file, or loosen the settings above.
  await connection.run('SET enable_external_access = false')
  await connection.run('SET lock_configuration = true')
  await connection.run(SCHEMA)
  return connection
}

// Design D-5 and Q-2: `fts` is downloaded once into ~/.duckdb and loaded from there afterwards.
// DuckDB fetches over https only through its httpfs extension, so httpfs comes first, from DuckDB's
// built-in core repository (signature-checked like every extension here); fts then comes from the
// https repository security F-6 names.
async function loadFts(connection: DuckDBConnection): Promise<void> {
  const loaded = await connection.run('LOAD fts').then(() => true, () => false) // not installed yet
  if (loaded) return
  await connection.run('INSTALL httpfs')
  await connection.run('LOAD httpfs')
  await connection.run("SET custom_extension_repository = 'https://extensions.duckdb.org'")
  await connection.run('INSTALL fts')
  await connection.run('LOAD fts')
}

async function inTransaction(connection: DuckDBConnection, work: () => Promise<void>): Promise<void> {
  await connection.run('BEGIN TRANSACTION')
  try {
    await work()
    await connection.run('COMMIT')
  } catch (failure) {
    await connection.run('ROLLBACK')
    throw failure
  }
}

async function deleteChunks(connection: DuckDBConnection, id: string): Promise<void> {
  await connection.run('DELETE FROM chunk_call WHERE chunk_id IN (SELECT id FROM chunk WHERE repo_id = ?)', [id])
  await connection.run('DELETE FROM chunk WHERE repo_id = ?', [id])
}

async function insertChunks(connection: DuckDBConnection, id: string, chunks: NewChunk[]): Promise<void> {
  const insert: DuckDBPreparedStatement = await connection.prepare(INSERT_CHUNK)
  const insertCall: DuckDBPreparedStatement = await connection.prepare(INSERT_CALL)
  try {
    for (const chunk of chunks) {
      insert.bind([id, chunk.file, chunk.startLine, chunk.endLine, chunk.kind, chunk.symbol, chunk.language, chunk.text])
      const chunkId = (await insert.runAndReadAll()).getRows()[0]?.[0] ?? null
      for (const name of chunk.calls) {
        insertCall.bind([chunkId, name])
        await insertCall.run()
      }
    }
  } finally {
    insert.destroySync()
    insertCall.destroySync()
  }
}

// TIMESTAMP holds no zone; the index keeps UTC, read back as ISO with a Z.
function utcText(time: Date): string {
  return time.toISOString().replace('T', ' ').replace('Z', '')
}
