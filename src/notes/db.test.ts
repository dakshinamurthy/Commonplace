import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from './db'

async function databaseNames(): Promise<(string | undefined)[]> {
  return (await indexedDB.databases()).map((database) => database.name)
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => vi.unstubAllEnvs())

// TC-034, M-11 (R-016): the demo keeps its notes in a database of its own name, so opening it from
// disk never mixes with, or reads, a served app's data.
describe('the database name', () => {
  it('is "commonplace" in the served build', async () => {
    await getDb()

    expect(await databaseNames()).toEqual(['commonplace'])
  })

  it('is the name the demo build sets, and not "commonplace"', async () => {
    vi.stubEnv('VITE_DB_NAME', 'commonplace-demo')

    await getDb()

    expect(await databaseNames()).toEqual(['commonplace-demo'])
  })
})
