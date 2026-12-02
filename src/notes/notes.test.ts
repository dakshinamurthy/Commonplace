import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from './db'
import { keepDraft, saveDraft } from './drafts'
import { getNote, updateNote } from './notes'
import type { Attachment, Draft, NoteEdits } from './types'

const KEPT: NoteEdits = { title: 'Agent guide', text: 'Original body', tags: ['ai-coding'], urls: ['https://example.com/guide'] }

// A kept note, made the way the app makes one: a draft that Keep turns into a note.
async function aKeptNote(): Promise<string> {
  const attachment: Attachment = { id: 'a1', data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
  const draft: Draft = { id: 'd1', attachmentId: 'a1', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T14:02:00.000Z' }
  await saveDraft(draft, attachment)
  const kept = await keepDraft('d1', KEPT)
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TC-021 updateNote', () => {
  it('stores the new fields so they are read back after the database is reopened, with updatedAt advanced', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T14:05:00.000Z'))
    const id = await aKeptNote()
    const before = await getNote(id)
    vi.setSystemTime(new Date('2026-12-02T09:00:00.000Z'))

    const result = await updateNote(id, {
      title: ' Agent guide v2 ',
      text: 'Edited body',
      tags: ['New-Tag', 'demo', 'new-tag'],
      urls: ['https://example.com/v2'],
    })

    expect(result.ok).toBe(true)
    await closeDb() // the next read opens the database again, as a reload does
    expect(await getNote(id)).toEqual({
      ...before,
      title: 'Agent guide v2',
      text: 'Edited body',
      tags: ['new-tag', 'demo'],
      urls: ['https://example.com/v2'],
      updatedAt: '2026-12-02T09:00:00.000Z',
    })
  })

  it('keeps the image, the capture time and the id, and does not add a second note', async () => {
    const id = await aKeptNote()
    const before = await getNote(id)

    await updateNote(id, { ...KEPT, text: 'Edited body' })

    const after = await getNote(id)
    expect(after?.attachmentId).toBe(before?.attachmentId)
    expect(after?.capturedAt).toBe(before?.capturedAt)
    expect(await (await getDb()).count('notes')).toBe(1)
  })

  it('calls an empty title "Untitled", the same as Keep does', async () => {
    const id = await aKeptNote()

    await updateNote(id, { ...KEPT, title: '  ' })

    expect((await getNote(id))?.title).toBe('Untitled')
  })

  it('returns the note as stored, so a screen can show it without reading again', async () => {
    const id = await aKeptNote()

    const result = await updateNote(id, { ...KEPT, text: 'Edited body' })

    if (!result.ok) throw new Error(result.message)
    expect(result.note).toEqual(await getNote(id))
  })

  it('reports a note that does not exist and stores nothing', async () => {
    const result = await updateNote('missing-id', KEPT)

    expect(result).toEqual({ ok: false, reason: 'missing', message: 'This note no longer exists.' })
    expect(await (await getDb()).count('notes')).toBe(0)
  })

  it('reads and writes in one readwrite transaction on notes', async () => {
    const id = await aKeptNote()
    const db = await getDb()
    const transaction = vi.spyOn(db, 'transaction')

    await updateNote(id, { ...KEPT, text: 'Edited body' })

    expect(transaction).toHaveBeenCalledTimes(1)
    expect(transaction).toHaveBeenCalledWith('notes', 'readwrite')
  })
})

// The M-12 caps. Each refusal names the limit and leaves the stored note as it was.
describe('TC-SEC-012 updateNote refuses what is over a limit', () => {
  const refusals: [string, Partial<NoteEdits>, string][] = [
    ['a title over 200 characters', { title: 'x'.repeat(201) }, 'Title can be at most 200 characters.'],
    ['text over 100,000 characters', { text: 'x'.repeat(100_001) }, 'Text can be at most 100,000 characters.'],
    ['more than 20 tags', { tags: Array.from({ length: 21 }, (_, i) => `tag${i}`) }, 'A note can have at most 20 tags.'],
    ['a tag over 50 characters', { tags: ['x'.repeat(51)] }, 'A tag can be at most 50 characters.'],
    ['more than 100 URLs', { urls: Array.from({ length: 101 }, (_, i) => `https://example.com/${i}`) }, 'A note can have at most 100 URLs.'],
    ['a URL that is not http or https', { urls: ['javascript:alert(1)'] }, 'Each URL must start with http:// or https://.'],
    ['a URL with a password in it', { urls: ['https://user:secret@example.com/'] }, 'Each URL must start with http:// or https://.'],
    ['a URL over 2048 characters', { urls: [`https://example.com/${'x'.repeat(2048)}`] }, 'Each URL must start with http:// or https://.'],
  ]

  it.each(refusals)('%s', async (_name, change, message) => {
    const id = await aKeptNote()
    const before = await getNote(id)

    const result = await updateNote(id, { ...KEPT, ...change })

    expect(result).toEqual({ ok: false, reason: 'invalid', message })
    expect(await getNote(id)).toEqual(before)
  })

  it('accepts text of exactly 100,000 characters and a title of exactly 200', async () => {
    const id = await aKeptNote()

    const result = await updateNote(id, { ...KEPT, title: 'x'.repeat(200), text: 'y'.repeat(100_000) })

    expect(result.ok).toBe(true)
  })
})
