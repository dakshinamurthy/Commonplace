import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDb } from './db'
import { keepDraft, saveDraft } from './drafts'
import { listNotes } from './notes'
import type { Attachment, NoteEdits } from './types'

const EDITS: NoteEdits = { title: 'Agent guide', text: 'Body', tags: ['ai-coding'], urls: ['https://example.com/guide'] }

// A kept note, made the way the app makes one: a draft that Keep turns into a note.
async function keepNote(draftId: string, capturedAt: string, edits: NoteEdits): Promise<void> {
  const attachment: Attachment = { id: `a-${draftId}`, data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
  await saveDraft({ id: draftId, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt }, attachment)
  const kept = await keepDraft(draftId, edits)
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

// T-006: the Notes tab and the search index read every kept note through `listNotes`.
describe('listNotes', () => {
  it('is empty when nothing has been kept', async () => {
    expect(await listNotes()).toEqual([])
  })

  it('returns every kept note, the most recently captured first', async () => {
    await keepNote('d1', '2026-12-01T10:00:00.000Z', { ...EDITS, title: 'Older' })
    await keepNote('d2', '2026-12-01T12:00:00.000Z', { ...EDITS, title: 'Newer' })

    expect((await listNotes()).map((note) => note.title)).toEqual(['Newer', 'Older'])
  })
})
