import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from './db'
import { deleteAllData } from './deleteAll'
import { keepDraft, listDrafts, saveDraft } from './drafts'
import { addLink } from './links'
import { countNotes, getAttachment } from './notes'
import type { Attachment, Draft } from './types'

const NOTE: Parameters<typeof keepDraft>[1] = { title: 'Agent guide', text: 'Body', tags: [], urls: [] }

function image(id: string): Attachment {
  return { id, data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
}

function draft(id: string, attachmentId: string): Draft {
  return { id, attachmentId, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: `2026-12-01T14:0${id.length}:00.000Z` }
}

// Two kept notes linked to each other, one more draft, and every image: everything the app stores.
async function fillEveryStore(): Promise<void> {
  await saveDraft(draft('d1', 'a1'), image('a1'))
  await saveDraft(draft('d2', 'a2'), image('a2'))
  await saveDraft(draft('d3', 'a3'), image('a3'))
  const first = await keepDraft('d1', NOTE)
  const second = await keepDraft('d2', { ...NOTE, title: 'Second' })
  if (!first.ok || !second.ok) throw new Error('could not keep the test notes')
  await addLink(first.noteId, second.noteId, 'Shared tag: x')
}

async function databaseNames(): Promise<(string | undefined)[]> {
  return (await indexedDB.databases()).map((database) => database.name)
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => vi.unstubAllEnvs())

// TC-SEC-011 (F-11, M-11): Delete all removes the database, so every store is empty and nothing of
// the data is left to read.
describe('deleteAllData', () => {
  it('removes every draft, note, link and image by deleting the database', async () => {
    await fillEveryStore()
    expect(await countNotes()).toBe(2)

    const result = await deleteAllData()

    expect(result).toEqual({ ok: true })
    expect(await databaseNames()).toEqual([])
  })

  it('leaves an app that opens empty', async () => {
    await fillEveryStore()
    await deleteAllData()

    expect(await listDrafts()).toEqual([])
    expect(await countNotes()).toBe(0)
    expect(await getAttachment('a1')).toBeUndefined()
    expect(await (await getDb()).getAll('links')).toEqual([])
  })

  it('works when the app has no data and no open connection yet', async () => {
    expect(await deleteAllData()).toEqual({ ok: true })
  })

  it('closes this tab\'s own connection first, so it does not block itself', async () => {
    await getDb()

    expect(await deleteAllData()).toEqual({ ok: true })
  })

  // M-11: another tab still holding the database blocks the delete; the data stays and the caller
  // is told to close the other tabs.
  it('reports "blocked" and keeps the data while another connection stays open', async () => {
    await fillEveryStore()
    const otherTab = await openWithoutClosing('commonplace')

    const result = await deleteAllData()

    expect(result).toEqual({ ok: false, reason: 'blocked', message: 'Close other Commonplace tabs' })
    // Read through the other connection: the browser holds new connections until the delete is over.
    expect(await countIn(otherTab, 'notes')).toBe(2)
    expect(await countIn(otherTab, 'links')).toBe(1)
    otherTab.close()
  })

  // M-11, "close connections on versionchange": a tab running this code steps aside when the
  // database is deleted, so an ordinary second tab never blocks Delete all.
  it('is not blocked by another tab of the app, because every tab closes on versionchange', async () => {
    await fillEveryStore() // this connection stands for the other tab's

    const outcome = await deleteFromOutside('commonplace')

    expect(outcome).toBe('deleted')
    expect(await databaseNames()).toEqual([])
    expect(await countNotes()).toBe(0) // the next read opens the database again, empty
  })

  it('deletes only the demo database in the demo build', async () => {
    vi.stubEnv('VITE_DB_NAME', 'commonplace-demo')
    await fillEveryStore()
    vi.unstubAllEnvs()
    await closeDb()
    await saveDraft(draft('d9', 'a9'), image('a9')) // the served app's database, "commonplace"
    await closeDb()
    vi.stubEnv('VITE_DB_NAME', 'commonplace-demo')

    const result = await deleteAllData()

    expect(result).toEqual({ ok: true })
    expect(await databaseNames()).toEqual(['commonplace'])
  })
})

// A second connection that ignores `versionchange`, the way a tab running older code would.
function openWithoutClosing(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('open failed'))
  })
}

// Deletes the database the way another tab's Delete all does, and says whether it had to wait.
function deleteFromOutside(name: string): Promise<'deleted' | 'blocked'> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onblocked = () => resolve('blocked')
    request.onsuccess = () => resolve('deleted')
    request.onerror = () => reject(new Error('delete failed'))
  })
}

function countIn(db: IDBDatabase, store: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).count()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('count failed'))
  })
}
