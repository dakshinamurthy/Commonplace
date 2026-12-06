// TC-040 (R-008, design D-4): Related reads the search index's notes, which hold a PDF's full text,
// not the notes list, which cuts it to 300 characters.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { finishPdfNote, startPdfNote } from '../../../server/pdf/pdfStore.ts'
import type { Store } from '../../../server/store/database.ts'
import { getNote, keepDraft, saveDraft } from '../../notes'
import { startTestStore } from '../../notes/testStore'
import { readAll } from './useRelated'

let store: Store
let stopStore: () => Promise<void>

beforeEach(async () => {
  stopStore = await startTestStore((opened) => (store = opened))
})

afterEach(() => stopStore())

it('suggests a PDF note by words that come only after its first 300 characters', async () => {
  const { noteId } = await startPdfNote(store, 'survey.pdf')
  const text = `${'Breeding birds at three sites. '.repeat(12)}Lapwing concentrated where the water table stayed high.`
  await finishPdfNote(store, noteId!, { kind: 'parts', title: undefined, pages: 1, parts: [{ headings: [], text }] })
  await saveDraft({ id: 'd1', source: 'link', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T10:00:00.000Z' })
  const kept = await keepDraft('d1', { title: 'Wetland notes', text: 'Lapwing concentrated where the water table stays high', tags: [], urls: [] })
  if (!kept.ok) throw new Error(kept.message)

  const { suggestions } = await readAll((await getNote(kept.noteId))!)

  expect(suggestions.map((suggestion) => suggestion.note.id)).toEqual([noteId])
})
