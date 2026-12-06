// PDF notes seen from the app (design D-3, D-4, D-6; security F-11): what the list, the full-text
// read and an edit do, against the real store behind the real HTTP server.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { finishPdfNote, startPdfNote } from '../../server/pdf/pdfStore.ts'
import type { Store } from '../../server/store/database.ts'
import { getNote, listNotes, listPdfTexts, updateNote } from './index'
import { startTestStore } from './testStore'

let store: Store
let stopStore: () => Promise<void>

beforeEach(async () => {
  stopStore = await startTestStore((opened) => (store = opened))
})

afterEach(() => stopStore())

async function pdfNote(text: string): Promise<string> {
  const { noteId } = await startPdfNote(store, 'survey.pdf')
  await finishPdfNote(store, noteId!, { kind: 'parts', title: undefined, pages: 1, parts: [{ headings: [], text }] })
  return noteId!
}

// TC-041 (spec D-2, design D-6): the cap reads the full note from `getNote`, never the list copy.
describe('TC-041 editing the title of a long PDF note', () => {
  it('refuses a title edit on a note over 100,000 characters and saves nothing', async () => {
    const id = await pdfNote('x'.repeat(100_001))
    expect((await listNotes())[0]!.text).toHaveLength(300)
    const note = (await getNote(id))!

    const result = await updateNote(id, { ...note, title: 'Field survey 2025' }, ['title'])

    expect(result).toEqual({ ok: false, reason: 'invalid', message: 'Text can be at most 100,000 characters.' })
    expect((await getNote(id))?.title).toBe('survey')
  })

  it('saves a title edit on a note under the cap, and leaves its text whole', async () => {
    const text = 'y'.repeat(5_000)
    const id = await pdfNote(text)
    const note = (await getNote(id))!

    const result = await updateNote(id, { ...note, title: 'Field survey 2025' }, ['title'])

    expect(result.ok).toBe(true)
    expect(await getNote(id)).toMatchObject({ title: 'Field survey 2025', text })
  })
})

it('reads the full text of converted PDF notes', async () => {
  const id = await pdfNote(`${'a '.repeat(400)}concentrated`)
  expect(await listPdfTexts()).toEqual([{ id, text: expect.stringContaining('concentrated') as string }])
})
