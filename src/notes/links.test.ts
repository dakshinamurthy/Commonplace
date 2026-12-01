import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDb, getDb } from './db'
import { keepDraft, saveDraft } from './drafts'
import { addLink, backlinksOf, linksFrom, removeLink } from './links'
import { getNote } from './notes'
import type { Attachment } from './types'

// A kept note, made the way the app makes one; returns its id.
async function keepNote(title: string): Promise<string> {
  const attachment: Attachment = { id: `a-${title}`, data: new Blob(['png']), mime: 'image/png' }
  await saveDraft({ id: `d-${title}`, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T10:00:00.000Z' }, attachment)
  const kept = await keepDraft(`d-${title}`, { title, text: '', tags: ['ai-coding'], urls: [] })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

// TC-025 (R-008, D-10): links are stored once; both views are derived from them.
describe('links and backlinks', () => {
  it('shows the link on the source note and the backlink on the target, then neither after removal', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')

    expect(await addLink(a, b, 'Shared tag: ai-coding')).toEqual({ ok: true })

    expect((await linksFrom(a)).map((note) => note.title)).toEqual(['Note B'])
    expect((await backlinksOf(b)).map((note) => note.title)).toEqual(['Note A'])
    expect(await backlinksOf(a)).toEqual([])
    expect(await linksFrom(b)).toEqual([])

    await removeLink(a, b)

    expect(await linksFrom(a)).toEqual([])
    expect(await backlinksOf(b)).toEqual([])
  })

  it('stores each link once, with its reason, and nothing on either note (D-10)', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')
    const noteBefore = await getNote(b)

    await addLink(a, b, 'Shared tag: ai-coding')
    await addLink(a, b, 'Shared tag: ai-coding')

    const stored = await (await getDb()).getAll('links')
    expect(stored).toEqual([{ fromId: a, toId: b, reason: 'Shared tag: ai-coding', createdAt: expect.any(String) }])
    expect(await getNote(b)).toEqual(noteBefore)
  })

  it('refuses a link to itself or to a note that does not exist, and stores nothing', async () => {
    const a = await keepNote('Note A')

    expect(await addLink(a, a, 'x')).toMatchObject({ ok: false, reason: 'invalid' })
    expect(await addLink(a, 'gone', 'x')).toMatchObject({ ok: false, reason: 'missing' })
    expect(await addLink('gone', a, 'x')).toMatchObject({ ok: false, reason: 'missing' })
    expect(await (await getDb()).count('links')).toBe(0)
  })

  it('lists the other end of every link of a note', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')
    const c = await keepNote('Note C')
    await addLink(a, b, 'x')
    await addLink(a, c, 'x')
    await addLink(c, a, 'x')

    expect((await linksFrom(a)).map((note) => note.title).sort()).toEqual(['Note B', 'Note C'])
    expect((await backlinksOf(a)).map((note) => note.title)).toEqual(['Note C'])
  })

  it('removing a link that does not exist is harmless', async () => {
    await expect(removeLink('x', 'y')).resolves.toBeUndefined()
  })
})
