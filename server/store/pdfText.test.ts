// TC-SEC-016 (security F-11, design D-3, D-4): the notes list carries a short copy of a PDF's text,
// `/notes/pdf-text` carries all of it, and a PDF's text cannot be saved over. Real in-memory DuckDB
// behind the real HTTP server, so the route order is tried too.
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { finishPdfNote, startPdfNote } from '../pdf/pdfStore.ts'
import { Store } from './database.ts'
import { keepDraft, saveDraft } from './draftsStore.ts'
import { readNoteById } from './notesStore.ts'
import { storeServer } from './server.ts'

const LONG = `${'Breeding birds at three wetland sites. '.repeat(20)}Lapwing were concentrated at Long Meadow.`

let store: Store
let base: string
let stop: () => Promise<void>

beforeEach(async () => {
  store = await Store.open(':memory:')
  const server = storeServer(store)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}/api/store`
  stop = async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
})

afterEach(() => stop())

async function pdfNote(fileName: string, text: string, finish = true): Promise<string> {
  const { noteId } = await startPdfNote(store, fileName)
  if (finish) await finishPdfNote(store, noteId!, { kind: 'parts', title: undefined, pages: 1, parts: [{ headings: [], text }] })
  return noteId!
}

async function linkNote(text: string): Promise<string> {
  await saveDraft(store, { id: 'd1', source: 'link', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T10:00:00.000Z' })
  const kept = await keepDraft(store, 'd1', { title: 'Wetland notes', text, tags: [], urls: [] })
  if (!kept.ok) throw new Error(kept.message)
  return kept.noteId
}

async function get(path: string): Promise<unknown> {
  const response = await fetch(`${base}${path}`)
  expect(response.status).toBe(200)
  return response.json()
}

function put(id: string, fields: Record<string, unknown>) {
  return fetch(`${base}/notes/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields }) })
}

test('the list cuts a long PDF note to 300 characters and says so; other notes are whole', async () => {
  const pdf = await pdfNote('survey.pdf', LONG)
  const link = await linkNote(LONG)
  const listed = (await get('/notes')) as Array<{ id: string; text: string; textTrimmed?: boolean }>
  const pdfCopy = listed.find((note) => note.id === pdf)!
  expect(pdfCopy.text.length).toBe(300)
  expect(pdfCopy.textTrimmed).toBe(true)
  expect(listed.find((note) => note.id === link)).toMatchObject({ text: LONG })
  expect(listed.find((note) => note.id === link)).not.toHaveProperty('textTrimmed')
})

test('pdf-text gives the full text of converted PDF notes only, and is not read as a note id', async () => {
  const done = await pdfNote('survey.pdf', LONG)
  await pdfNote('pending.pdf', LONG, false)
  await linkNote('Not a PDF')
  const texts = (await get('/notes/pdf-text')) as Array<{ id: string; text: string }>
  expect(texts).toHaveLength(1)
  expect(texts[0]!.id).toBe(done)
  expect(texts[0]!.text).toContain('Lapwing were concentrated at Long Meadow.')
})

test("a PDF note's text is refused and nothing is saved; its title still saves", async () => {
  const id = await pdfNote('survey.pdf', LONG)
  const before = await readNoteById(store, id)
  const refused = await put(id, { text: 'short' })
  expect(refused.status).toBe(400)
  expect(await refused.json()).toEqual({ error: "A PDF's text cannot be edited." })
  expect((await readNoteById(store, id))?.text).toBe(before?.text)

  expect((await put(id, { title: 'Field survey 2025' })).status).toBe(200)
  expect(await readNoteById(store, id)).toMatchObject({ title: 'Field survey 2025', text: before?.text })
})

test('a link note’s text still saves', async () => {
  const id = await linkNote('old')
  expect((await put(id, { text: 'new' })).status).toBe(200)
  expect((await readNoteById(store, id))?.text).toBe('new')
})
