import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDb, getDb } from './db'
import { deleteNote } from './deleteNote'
import { keepDraft, saveDraft } from './drafts'
import { addLink, backlinksOf, linksFrom } from './links'
import { getAttachment, getNote, removeUrl } from './notes'
import type { Attachment } from './types'

const URLS = ['https://example.com/guide', 'https://example.com/talk', 'https://example.com/post']

// A kept note, made the way the app makes one: a draft with its own image that Keep turns into a note.
async function aKeptNote(n: number): Promise<string> {
  const attachment: Attachment = { id: `a${n}`, data: new Blob(['png'], { type: 'image/png' }), mime: 'image/png' }
  await saveDraft({ id: `d${n}`, attachmentId: `a${n}`, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T14:02:00.000Z' }, attachment)
  const kept = await keepDraft(`d${n}`, { title: `Note ${n}`, text: 'Body', tags: [], urls: URLS })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

describe('deleteNote', () => {
  it('removes the note, its screenshot and every link to or from it, and leaves other notes alone', async () => {
    const [a, b, c] = [await aKeptNote(1), await aKeptNote(2), await aKeptNote(3)]
    await addLink(a, b, 'test')
    await addLink(c, a, 'test')
    await addLink(b, c, 'test')

    expect(await deleteNote(a)).toEqual({ ok: true })

    expect(await getNote(a)).toBeUndefined()
    expect(await getAttachment('a1')).toBeUndefined()
    expect(await (await getDb()).getAll('links')).toEqual([expect.objectContaining({ fromId: b, toId: c })])
    expect(await backlinksOf(b)).toEqual([])
    expect((await linksFrom(b)).map((note) => note.id)).toEqual([c])
    expect(await getAttachment('a2')).toBeDefined()
  })

  it('says the note no longer exists when it was already deleted', async () => {
    expect(await deleteNote('gone')).toEqual({ ok: false, reason: 'missing', message: 'This note no longer exists.' })
  })
})

describe('removeUrl', () => {
  it('takes one URL out of the note and keeps the others in order', async () => {
    const id = await aKeptNote(1)

    const result = await removeUrl(id, 'https://example.com/talk')

    expect(result.ok && result.note.urls).toEqual(['https://example.com/guide', 'https://example.com/post'])
    expect((await getNote(id))?.urls).toEqual(['https://example.com/guide', 'https://example.com/post'])
  })

  it('says the note no longer exists when it was deleted in another tab', async () => {
    expect(await removeUrl('gone', 'https://example.com/guide')).toEqual({ ok: false, reason: 'missing', message: 'This note no longer exists.' })
  })
})
