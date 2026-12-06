import { DuckDBBlobValue, DuckDBConnection, DuckDBInstance, type DuckDBValue } from '@duckdb/node-api'
import { allowEveryNoteSource, allowFolderFileWithoutNote } from './migrations.ts'
import { NOTE_CLASSIFICATION, SCHEMA } from './schema.ts'

export type Row = Record<string, unknown>

// One connection to one DuckDB file. Every call goes through a queue, so a transaction never
// interleaves with another request's statements on the shared connection.
export class Store {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly connection: DuckDBConnection

  // Parameters are assigned by hand: Node runs this file by stripping types, which parameter
  // properties would break.
  private constructor(connection: DuckDBConnection) {
    this.connection = connection
  }

  static async open(path: string): Promise<Store> {
    const instance = await DuckDBInstance.create(path)
    const connection = await instance.connect()
    await connection.run("SET TimeZone = 'UTC'")
    await connection.run(SCHEMA)
    await connection.run(NOTE_CLASSIFICATION)
    await allowEveryNoteSource(connection)
    await allowFolderFileWithoutNote(connection)
    return new Store(connection)
  }

  // Runs `work` alone on the connection, inside BEGIN and COMMIT; a throw rolls everything back.
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    const run = this.queue.then(() => this.inTransaction(work))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    await this.connection.run('BEGIN TRANSACTION')
    try {
      const result = await work(new Tx(this.connection))
      await this.connection.run('COMMIT')
      return result
    } catch (failure) {
      await this.connection.run('ROLLBACK')
      throw failure
    }
  }

  close(): void {
    this.connection.closeSync()
  }
}

// The statements a store function may run inside its transaction.
export class Tx {
  private readonly connection: DuckDBConnection

  constructor(connection: DuckDBConnection) {
    this.connection = connection
  }

  async run(sql: string, values: DuckDBValue[] = []): Promise<void> {
    await this.connection.run(sql, values)
  }

  // Rows as plain JSON values: lists become arrays, blobs and timestamps become strings.
  async rows(sql: string, values: DuckDBValue[] = []): Promise<Row[]> {
    const reader = await this.connection.runAndReadAll(sql, values)
    return reader.getRowObjectsJson() as Row[]
  }

  // The bytes of the first row's first column, for a BLOB.
  async bytes(sql: string, values: DuckDBValue[] = []): Promise<Uint8Array | undefined> {
    const reader = await this.connection.runAndReadAll(sql, values)
    const value = reader.getRows()[0]?.[0]
    return value instanceof DuckDBBlobValue ? value.bytes : undefined
  }

  async first(sql: string, values: DuckDBValue[] = []): Promise<Row | undefined> {
    return (await this.rows(sql, values))[0]
  }
}
