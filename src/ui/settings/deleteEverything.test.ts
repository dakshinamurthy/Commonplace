import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '../../notes/db'
import { keepDraft, saveDraft } from '../../notes'
import { cancelAllOcr } from '../../capture'
import { loadSearchIndex } from '../notes/noteSearch'
import { createBlobUrl, liveBlobUrlCount } from '../blobUrls'
import { deleteAllRecipes } from '../../recipes/api'
import { deleteEverything } from './deleteEverything'

// The OCR queue is the boundary here: this test only needs to know it was told to stop, and when.
vi.mock('../../capture', () => ({ cancelAllOcr: vi.fn() }))
// The helper is the boundary for recipes on disk; its own tests cover removing the folder.
vi.mock('../../recipes/api', () => ({ deleteAllRecipes: vi.fn() }))

async function aKeptNote(): Promise<string> {
  const data = new Blob(['png bytes'], { type: 'image/png' })
  await saveDraft(
    { id: 'd1', attachmentId: 'a1', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T14:02:00.000Z' },
    { id: 'a1', data, mime: 'image/png' },
  )
  const kept = await keepDraft('d1', { title: 'Agent guide', text: 'Prompting tips', tags: [], urls: [] })
  if (!kept.ok) throw new Error('could not keep the test note')
  return kept.noteId
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
  vi.stubGlobal('window', new EventTarget())
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test/${Math.random()}`)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.mocked(cancelAllOcr).mockClear()
})

// TC-SEC-011 (M-11, D-24): everything goes: OCR work, stored data, the search index, blob URLs.
describe('deleteEverything', () => {
  it('cancels OCR before it deletes, then empties the database, the search index and the blob URLs', async () => {
    await aKeptNote()
    const index = await loadSearchIndex()
    expect(index.search('prompting')).toHaveLength(1)
    createBlobUrl(new Blob(['x']))
    const deleteDatabase = vi.spyOn(indexedDB, 'deleteDatabase')

    const result = await deleteEverything()

    expect(result).toEqual({ ok: true })
    expect(vi.mocked(cancelAllOcr).mock.invocationCallOrder[0]).toBeLessThan(deleteDatabase.mock.invocationCallOrder[0] ?? -1)
    expect((await indexedDB.databases()).map((database) => database.name)).toEqual([])
    expect(index.all()).toEqual([])
    expect(index.search('prompting')).toEqual([])
    expect(liveBlobUrlCount()).toBe(0)
  })

  it('keeps the search index and blob URLs when another tab blocks the delete', async () => {
    const noteId = await aKeptNote()
    const index = await loadSearchIndex()
    const note = (await (await getDb()).get('notes', noteId))!
    index.upsert(note)
    createBlobUrl(new Blob(['x']))
    const otherTab = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('commonplace')
      request.onsuccess = () => resolve(request.result)
    })

    const result = await deleteEverything()

    expect(result).toMatchObject({ ok: false, reason: 'blocked' })
    expect(vi.mocked(cancelAllOcr)).toHaveBeenCalledTimes(1)
    expect(index.search('prompting')).toHaveLength(1)
    expect(liveBlobUrlCount()).toBe(1)
    otherTab.close()
  })

  it('removes the recipes on disk too, once the browser data is gone', async () => {
    await aKeptNote()
    expect(await deleteEverything()).toEqual({ ok: true })
    expect(deleteAllRecipes).toHaveBeenCalled()
  })
})
