import { chmod } from 'node:fs/promises'
import { dirname } from 'node:path'
import { type DuckDBConnection, DuckDBInstance, type DuckDBPreparedStatement, type DuckDBValue } from '@duckdb/node-api'
import { privateFolder } from './privateFiles.ts'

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

// Design D-16: DuckDB lets one process hold the file; another Commonplace holding it makes every
// repo route answer 503 `index-busy`. The next request tries to open it again.
export class IndexBusy extends Error {}
// Design D-5 / TC-027: `fts` couldn't be loaded (offline before its first download). The repo fails
// `fts-unavailable`; there is no fallback search. Each index job tries to load it again (Refresh).
export class FtsUnavailable extends Error {}

type LoadSearch = (connection: DuckDBConnection) => Promise<void>
interface Opened {
  instance: DuckDBInstance
  connection: DuckDBConnection
  search: boolean // whether fts loaded
}

export class IndexDb {
  private readonly path: string
  private readonly loadSearch: LoadSearch
  private connection?: Promise<Opened>
  private started = false // set once the index has opened; D-13 runs only on that first open
  private queue: Promise<unknown> = Promise.resolve()

  // `loadSearch` is a seam for tests that need fts to fail to load.
  constructor(path: string, loadSearch: LoadSearch = loadFts) {
    this.path = path
    this.loadSearch = loadSearch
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
  // Throws FtsUnavailable when fts still can't load.
  writeChunks(job: Job, files: number, chunks: NewChunk[]): Promise<boolean> {
    return this.alone(async (opened) => {
      const c = await this.searchable(opened)
      if (!(await isCurrent(c, job))) return false
      await inTransaction(c, async () => {
        await deleteChunks(c, job.id)
        await insertChunks(c, job.id, chunks)
      })
      await c.run("PRAGMA create_fts_index('chunk', 'id', 'text', 'symbol', 'file', overwrite = 1)")
      await c.run(`UPDATE repo SET status = 'ready', files = ?, chunks = ?, error = NULL WHERE id = ?`, [files, chunks.length, job.id])
      return true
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
    if (generation === undefined) await this.alone((opened) => removeAll(opened.connection))
    else await this.ifCurrent({ id, generation }, removeAll)
  }

  // Rows of one read-only query, every value bound as a parameter (security F-14).
  read(sql: string, values: DuckDBValue[] = []): Promise<Row[]> {
    return this.alone(async ({ connection }) => (await connection.runAndReadAll(sql, values)).getRowObjectsJson() as Row[])
  }

  async close(): Promise<void> {
    const opening = this.connection
    this.connection = undefined
    const opened = await opening?.catch(() => undefined) // one that never opened has nothing to close
    if (opened) closeOpened(opened)
  }

  // The check and the work share one turn of the queue, so no other statement slips between them.
  private ifCurrent(job: Job, work: (connection: DuckDBConnection) => Promise<unknown>): Promise<boolean> {
    return this.alone(async ({ connection }) => {
      if (!(await isCurrent(connection, job))) return false
      await work(connection)
      return true
    })
  }

  // The connection with fts loaded. One opened without it is reopened, which tries fts again; this
  // runs inside the queue's turn, so no other statement is using the old connection.
  private async searchable(opened: Opened): Promise<DuckDBConnection> {
    if (opened.search) return opened.connection
    closeOpened(opened)
    const reopened = await this.connect()
    if (!reopened.search) throw new FtsUnavailable('fts is not available')
    return reopened.connection
  }

  // Opens the file; a failed open is forgotten, so the next request tries again (index-busy).
  private connect(): Promise<Opened> {
    const opening = openIndex(this.path, this.loadSearch, !this.started).then((opened) => {
      this.started = true
      return opened
    })
    this.connection = opening
    opening.catch(() => {
      if (this.connection === opening) this.connection = undefined
    })
    return opening
  }

  private async generationOf(sql: string, values: DuckDBValue[]): Promise<number | undefined> {
    const rows = await this.alone(async ({ connection }) => (await connection.runAndReadAll(sql, values)).getRows())
    const generation = rows[0]?.[0]
    return generation === undefined ? undefined : Number(generation)
  }

  // One connection, one statement sequence at a time: a transaction never interleaves with another
  // request's statements (the pattern of server/store/database.ts).
  private alone<T>(work: (opened: Opened) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => work(await (this.connection ?? this.connect())))
    this.queue = run.catch(() => undefined) // the caller sees the failure; the queue moves on
    return run
  }
}

async function isCurrent(connection: DuckDBConnection, job: Job): Promise<boolean> {
  const rows = (await connection.runAndReadAll('SELECT 1 FROM repo WHERE id = ? AND generation = ?', [job.id, job.generation])).getRows()
  return rows.length > 0
}

async function openIndex(path: string, loadSearch: LoadSearch, atStart: boolean): Promise<Opened> {
  await privateFolder(dirname(path))
  const instance = await DuckDBInstance.create(path, EXTENSION_SETTINGS).catch(busyOrThrow)
  await chmod(path, 0o600) // security F-10; the folder's 0700 also covers the .wal beside it
  const connection = await instance.connect()
  const search = await loadSearch(connection).then(
    () => true,
    (error: unknown) => {
      console.error('Could not load DuckDB full-text search.', error instanceof Error ? error.name : '') // name only (M-14)
      return false
    },
  )
  // From here on no statement can read or write any other file, or loosen the settings above.
  await connection.run('SET enable_external_access = false')
  await connection.run('SET lock_configuration = true')
  await connection.run(SCHEMA)
  // Design D-13: a job the last helper didn't finish is never resumed by itself.
  if (atStart) await connection.run("UPDATE repo SET status = 'failed', error = 'interrupted' WHERE status = 'indexing'")
  return { instance, connection, search }
}

function busyOrThrow(error: unknown): never {
  if (error instanceof Error && /Could not set lock|Conflicting lock/.test(error.message)) throw new IndexBusy('the index is open in another process')
  throw error
}

function closeOpened({ connection, instance }: Opened): void {
  connection.closeSync()
  instance.closeSync()
}

// Design D-5 and Q-2: `fts` is downloaded once into ~/.duckdb and loaded from there afterwards.
// DuckDB fetches over https only through its httpfs extension, so httpfs comes first, from DuckDB's
// built-in core repository (signature-checked like every extension here); fts then comes from the
// https repository security F-6 names.
export async function loadFts(connection: DuckDBConnection): Promise<void> {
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
