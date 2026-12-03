import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDb, getDb } from './db'
import { deleteNote } from './deleteNote'
import { discardDraft, keepDraft, saveDraft } from './drafts'
import { getNote, updateNote } from './notes'
import { sourceOf, type Draft } from './types'

const LINK = 'https://github.com/alesha-pro/tools'
const linkDraft = (id = 'd1'): Draft => ({ id, source: 'link', ocrText: '', urls: [LINK], ocrStatus: 'done', capturedAt: '2026-12-03T09:00:00.000Z' })

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

// TC-001 (R-006, D-2): records written before URL notes have no `source`; they are screenshots.
describe('TC-001 sourceOf', () => {
  it('reads a record without source as a screenshot, and keeps an explicit one', () => {
    expect(sourceOf({})).toBe('screenshot')
    expect(sourceOf({ source: 'screenshot' })).toBe('screenshot')
    expect(sourceOf({ source: 'link' })).toBe('link')
  })
})

// TC-002 (R-006): a link draft has no image, and Keep still makes a note.
describe('TC-002 a link draft without an image', () => {
  it('is saved and kept as a link note with its link and no attachment', async () => {
    expect(await saveDraft(linkDraft())).toEqual({ ok: true })

    const kept = await keepDraft('d1', { title: 'Colab launcher', text: 'Scripts', tags: [], urls: [LINK] })

    if (!kept.ok) throw new Error(kept.message)
    const note = await getNote(kept.noteId)
    expect(note).toMatchObject({ source: 'link', urls: [LINK], title: 'Colab launcher' })
    expect(note?.attachmentId).toBeUndefined()
    expect(await (await getDb()).getAll('drafts')).toEqual([])
  })
})

// TC-003 (R-006): delete and discard work when there is no image to remove.
describe('TC-003 delete and discard without an image', () => {
  it('deletes a link note and discards a link draft', async () => {
    await saveDraft(linkDraft('d1'))
    const kept = await keepDraft('d1', { title: 'T', text: '', tags: [], urls: [LINK] })
    if (!kept.ok) throw new Error(kept.message)
    await saveDraft(linkDraft('d2'))

    expect(await deleteNote(kept.noteId)).toEqual({ ok: true })
    await discardDraft('d2')

    expect(await getNote(kept.noteId)).toBeUndefined()
    expect(await (await getDb()).getAll('drafts')).toEqual([])
  })
})

// TC-014 (R-007): editing one link goes through the same checks as every note save (M-12).
describe('TC-014 editing a link', () => {
  async function aNote(): Promise<string> {
    await saveDraft(linkDraft('d1'))
    const kept = await keepDraft('d1', { title: 'T', text: '', tags: [], urls: [LINK, 'https://example.com/b'] })
    if (!kept.ok) throw new Error(kept.message)
    return kept.noteId
  }

  it('saves the edited address in its place', async () => {
    const id = await aNote()

    const result = await updateNote(id, { title: 'T', text: '', tags: [], urls: ['https://ok.example/x', 'https://example.com/b'] })

    expect(result.ok && result.note.urls).toEqual(['https://ok.example/x', 'https://example.com/b'])
  })

  it.each([['javascript:alert(1)'], ['nope']])('refuses %j and keeps the note as it was', async (bad) => {
    const id = await aNote()

    expect(await updateNote(id, { title: 'T', text: '', tags: [], urls: [bad, 'https://example.com/b'] })).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Each URL must start with http:// or https://.',
    })
    expect((await getNote(id))?.urls).toEqual([LINK, 'https://example.com/b'])
  })
})
