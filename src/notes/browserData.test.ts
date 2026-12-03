// The browser copy of older notes (IndexedDB): Delete all removes it, and a failed move to the
// store is raised, never silent. Runs the real store behind the real server (startTestStore).
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { deleteAllData } from './deleteAll'
import { ImportFailedError, importFromBrowserOnce } from './importFromBrowser'
import { startTestStore } from './testStore'

const OLD_DATABASE = 'commonplace'

async function keepOldNote(): Promise<void> {
  const db = await openDB(OLD_DATABASE, 1, { upgrade: (upgrading) => ['notes', 'drafts', 'links', 'attachments'].forEach((name) => upgrading.createObjectStore(name, { keyPath: 'id' })) })
  const now = new Date().toISOString()
  await db.put('notes', { id: 'old', title: 'Old note', text: '', tags: [], urls: [], source: 'link', capturedAt: now, updatedAt: now })
  db.close()
}

async function oldDatabaseExists(): Promise<boolean> {
  return (await indexedDB.databases()).some((database) => database.name === OLD_DATABASE)
}

describe('with the store running', () => {
  let stop: () => Promise<void>
  beforeEach(async () => {
    stop = await startTestStore()
  })
  afterEach(async () => {
    await stop()
    indexedDB.deleteDatabase(OLD_DATABASE)
    vi.unstubAllGlobals()
  })

  test('Delete all removes the browser copy as well as the store, and nothing comes back on the next load', async () => {
    await keepOldNote()
    await importFromBrowserOnce()
    expect(await deleteAllData()).toEqual({ ok: true })
    expect(await oldDatabaseExists()).toBe(false)
    await importFromBrowserOnce()
    const notes = (await (await fetch('/api/store/notes')).json()) as unknown[]
    expect(notes).toEqual([])
  })

  test('Delete all deletes nothing while another tab holds the browser copy open', async () => {
    await keepOldNote()
    const held = await openDB(OLD_DATABASE)
    held.close = () => undefined // a tab that never lets go
    expect(await deleteAllData()).toEqual({ ok: false, reason: 'blocked', message: 'Close other Commonplace tabs' })
  })
})

test('a failed move raises ImportFailedError, so the app can say so', async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 500 })))
  await expect(importFromBrowserOnce()).rejects.toBeInstanceOf(ImportFailedError)
  vi.unstubAllGlobals()
})
