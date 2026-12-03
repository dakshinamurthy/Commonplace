import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankPng } from '../../e2e/fixtures/images'
import { closeDb } from '../notes/db'
import { listDrafts } from '../notes/drafts'
import { addImage } from './addImage'
import { OcrQueue } from './ocrQueue'

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('addImage when storage is full', () => {
  it('returns a typed storage-full result, stores nothing and queues no OCR', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const queue = new OcrQueue({ createWorker: async () => ({ recognize: async () => '', terminate: async () => undefined }) })
    const enqueue = vi.spyOn(queue, 'enqueue')

    const result = await addImage(new File([blankPng(40, 30)], 'blank.png', { type: 'image/png' }), queue)

    expect(result).toEqual({
      ok: false,
      reason: 'storage-full',
      message: 'Browser storage is full — delete notes you no longer need',
    })
    expect(enqueue).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(await listDrafts()).toEqual([])
  })
})
