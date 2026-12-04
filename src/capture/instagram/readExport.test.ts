import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fakeCollections, fakeSaved, savedItem } from './fakeExport'
import { entryFilter, readExport } from './readExport'

const SAVED = fakeSaved([savedItem('slowfoodsunday', 'reel/Cx1', 1772582400)])
const json = (value: unknown) => strToU8(JSON.stringify(value))

function zipFile(name: string, entries: Record<string, Uint8Array>): File {
  return new File([new Uint8Array(zipSync(entries))], name, { type: 'application/zip' })
}

describe('UT-06/UT-07/UT-08 readExport', () => {
  it('reads saved_posts.json and saved_collections.json from nested folders in a zip', async () => {
    const collections = fakeCollections({ Recipes: ['reel/Cx1'] })
    const file = zipFile('instagram-export.zip', {
      'your_instagram_activity/saved/saved_posts.json': json(SAVED),
      'your_instagram_activity/saved/saved_collections.json': json(collections),
      'media/photo.jpg': new Uint8Array([1, 2, 3]),
    })
    expect(await readExport(file)).toEqual({ ok: true, saved: SAVED, collections })
  })

  it('reads a bare saved_posts.json', async () => {
    const file = new File([JSON.stringify(SAVED)], 'saved_posts.json', { type: 'application/json' })
    expect(await readExport(file)).toEqual({ ok: true, saved: SAVED })
  })

  it('says a zip without saved_posts.json is not an export', async () => {
    const file = zipFile('holiday-photos.zip', { 'beach.jpg': new Uint8Array([1]) })
    expect(await readExport(file)).toEqual({ ok: false, message: "This isn't an Instagram export. holiday-photos.zip has no saved_posts.json." })
  })

  it('says a file that is neither zip nor JSON is not an export', async () => {
    const file = new File(['hello'], 'notes.txt')
    expect((await readExport(file)).ok).toBe(false)
  })

  it('refuses a saved_posts.json over 20 MB unpacked', async () => {
    const huge = new Uint8Array(21 * 1024 * 1024).fill(32)
    const result = await readExport(zipFile('big.zip', { 'saved_posts.json': huge }))
    expect(result).toEqual({ ok: false, message: 'saved_posts.json in this file is too large to read (limit 20 MB).' })
  })

  it('refuses a file over 50 MB before reading it', async () => {
    const file = new File([], 'export.zip')
    Object.defineProperty(file, 'size', { value: 51 * 1024 * 1024 })
    expect(await readExport(file)).toEqual({ ok: false, message: 'This file is too large. An Instagram export of saved items is at most 50 MB.' })
  })
  it('SEC-01: unpacks only the first saved_posts.json and saved_collections.json, however many a zip holds (zip bomb)', () => {
    const filter = entryFilter()
    const accepted = ['a/saved_posts.json', 'b/saved_posts.json', 'c/saved_collections.json', 'd/saved_collections.json', 'photo.jpg']
      .filter((name) => filter({ name, originalSize: 1024 }))
    expect(accepted).toEqual(['a/saved_posts.json', 'c/saved_collections.json'])
    expect(filter.tooLarge()).toBe(false)
    expect(filter({ name: 'x/saved_posts.json', originalSize: 21 * 1024 * 1024 })).toBe(false)
  })

  it('SEC-01: an entry that understates its size is cut at the declared size, not unpacked in full', async () => {
    const bytes = zipSync({ 'saved_posts.json': new Uint8Array(1024 * 1024).fill(32) })
    const view = new DataView(bytes.buffer)
    for (let i = 0; i < bytes.length - 4; i++) {
      const signature = view.getUint32(i, true)
      if (signature === 0x04034b50) view.setUint32(i + 22, 10, true)
      if (signature === 0x02014b50) view.setUint32(i + 24, 10, true)
    }
    const result = await readExport(new File([new Uint8Array(bytes)], 'liar.zip'))
    expect(result).toEqual({ ok: false, message: "This isn't an Instagram export. liar.zip has no saved_posts.json." })
  })

  it('SEC-01: an entry named with ../ is only matched by name, never used as a path', async () => {
    const file = zipFile('odd.zip', { '../../etc/saved_posts.json': json(SAVED) })
    expect(await readExport(file)).toEqual({ ok: true, saved: SAVED })
  })
})
