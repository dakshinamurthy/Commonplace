import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countNotes, keepDraft, listDrafts, saveDraft } from '../../notes'
import { startTestStore } from '../../notes/testStore'
import { cancelAllOcr } from '../../capture'
import { loadSearchIndex } from '../notes/noteSearch'
import { createBlobUrl, liveBlobUrlCount } from '../blobUrls'
import { deleteAllRecipes } from '../../recipes/api'
import { deleteAllRepos } from '../../repos/api'
import { deleteEverything } from './deleteEverything'

// The OCR queue is the boundary here: this test only needs to know it was told to stop, and when.
vi.mock('../../capture', () => ({ cancelAllOcr: vi.fn() }))
// The helper is the boundary for recipes on disk; its own tests cover removing the folder.
vi.mock('../../recipes/api', () => ({ deleteAllRecipes: vi.fn() }))
vi.mock('../../repos/api', () => ({ deleteAllRepos: vi.fn() }))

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

let stopStore: () => Promise<void>

beforeEach(async () => {
  stopStore = await startTestStore()
  vi.stubGlobal('window', new EventTarget())
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test/${Math.random()}`)
})

afterEach(async () => {
  await stopStore()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.mocked(cancelAllOcr).mockClear()
})

// TC-SEC-011 (M-11, D-24): everything goes: OCR work, stored data, the search index, blob URLs.
describe('deleteEverything', () => {
  it('cancels OCR, then empties the store, the search index and the blob URLs', async () => {
    await aKeptNote()
    await saveDraft({ id: 'd2', ocrText: '', urls: [], ocrStatus: 'pending', capturedAt: '2026-12-01T15:00:00.000Z' })
    const index = await loadSearchIndex()
    expect(index.search('prompting')).toHaveLength(1)
    createBlobUrl(new Blob(['x']))

    const result = await deleteEverything()

    expect(result).toEqual({ ok: true })
    expect(cancelAllOcr).toHaveBeenCalledTimes(1)
    expect(await countNotes()).toBe(0)
    expect(await listDrafts()).toEqual([])
    expect(index.all()).toEqual([])
    expect(liveBlobUrlCount()).toBe(0)
  })

  it('removes the recipes on disk too, once the store is empty', async () => {
    await aKeptNote()
    expect(await deleteEverything()).toEqual({ ok: true })
    expect(deleteAllRecipes).toHaveBeenCalled()
  })

  // Review #1: the repos helper lets go of its index before the recipes helper removes the folder.
  it('clears the followed repos before the recipes helper removes ~/.commonplace', async () => {
    await aKeptNote()
    expect(await deleteEverything()).toEqual({ ok: true })
    expect(deleteAllRepos).toHaveBeenCalled()
    expect(vi.mocked(deleteAllRepos).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(deleteAllRecipes).mock.invocationCallOrder.at(-1)!)
  })
})
