import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from './db'
import { keepDraft, listDrafts, saveDraft } from './drafts'
import { getNote, updateNote } from './notes'
import type { Attachment, Draft, Note } from './types'

const EDITS = { title: 'Kept', text: 'Body', tags: [], urls: [] }

const DRAFT: Draft = {
  id: 'd1',
  attachmentId: 'a1',
  ocrText: 'read text',
  urls: [],
  ocrStatus: 'done',
  capturedAt: '2026-12-01T14:02:00.000Z',
}
const ATTACHMENT: Attachment = { id: 'a1', data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.restoreAllMocks()
})

// The browser's answer when the origin is out of space.
function quotaExceededOnPut(): void {
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
}

describe('TC-022 keepDraft when storage is full', () => {
  it('returns a typed storage-full result and leaves the draft and its image in storage', async () => {
    await saveDraft(DRAFT, ATTACHMENT)
    quotaExceededOnPut()

    const result = await keepDraft('d1', EDITS)

    expect(result).toEqual({
      ok: false,
      reason: 'storage-full',
      message: 'Browser storage is full — delete notes you no longer need',
    })
    vi.restoreAllMocks()
    expect(await listDrafts()).toEqual([DRAFT])
    expect(await (await getDb()).count('notes')).toBe(0)
    expect(await (await getDb()).count('attachments')).toBe(1)
  })

  it('still throws an error that is not a full-storage error', async () => {
    await saveDraft(DRAFT, ATTACHMENT)
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('broken', 'DataError')
    })

    await expect(keepDraft('d1', EDITS)).rejects.toThrow('broken')
  })
})

describe('updateNote when storage is full', () => {
  it('returns a typed storage-full result and leaves the saved note as it was', async () => {
    const note: Note = {
      id: 'n1',
      title: 'Saved',
      text: 'Saved body',
      tags: [],
      urls: [],
      attachmentId: 'a1',
      capturedAt: DRAFT.capturedAt,
      updatedAt: DRAFT.capturedAt,
    }
    await (await getDb()).put('notes', note)
    quotaExceededOnPut()

    const result = await updateNote('n1', { ...EDITS, title: 'Changed' })

    expect(result).toMatchObject({ ok: false, reason: 'storage-full' })
    vi.restoreAllMocks()
    expect(await getNote('n1')).toEqual(note)
  })
})
