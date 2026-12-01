import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { blankPng, MB, padTo, pngHeader } from '../../e2e/fixtures/images'
import { closeDb, getDb } from '../notes/db'
import { listDrafts } from '../notes/drafts'
import { addImage } from './addImage'

const NOT_AN_IMAGE = 'File must be a PNG, JPEG or WebP under 10 MB'

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

async function storedCounts(): Promise<[number, number]> {
  const db = await getDb()
  return [await db.count('drafts'), await db.count('attachments')]
}

// The seam of E2E-010 and E2E-007 below the browser: what `addImage` leaves in storage.
describe('addImage', () => {
  it('stores a valid PNG as a draft with its image, typed by its bytes rather than its name', async () => {
    const file = new File([blankPng(40, 30)], 'holiday.txt', { type: 'text/plain' })

    const result = await addImage(file)

    if (!result.ok) throw new Error(result.message)
    const [draft] = await listDrafts()
    expect(draft).toMatchObject({ id: result.draftId, ocrText: '', urls: [], ocrStatus: 'done' })
    expect(new Date(draft?.capturedAt ?? '').toISOString()).toBe(draft?.capturedAt)
    const stored = await (await getDb()).get('attachments', draft?.attachmentId ?? '')
    expect(stored?.mime).toBe('image/png')
    expect(stored?.data.size).toBe(blankPng(40, 30).length)
  })

  it.each([
    ['a text file', new File(['hello'], 'not-image.txt', { type: 'text/plain' }), NOT_AN_IMAGE],
    ['a 12 MB PNG', new File([padTo(pngHeader(40, 30), 12 * MB)], 'big.png', { type: 'image/png' }), NOT_AN_IMAGE],
    [
      'a PNG that declares 30000 x 30000 pixels',
      new File([pngHeader(30000, 30000)], 'huge.png', { type: 'image/png' }),
      'Image is too large: max 25 megapixels',
    ],
  ])('refuses %s and stores nothing', async (_name, file, message) => {
    expect(await addImage(file)).toEqual({ ok: false, message })

    expect(await storedCounts()).toEqual([0, 0])
  })
})
