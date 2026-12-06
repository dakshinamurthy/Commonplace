// PDF ingest in the store (pdf-ingest spike): Docling's output is checked, a PDF note fills in or
// says why not, a note deleted while converting stays deleted, and Claude gets the matching parts.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { Store } from '../store/database.ts'
import { deleteNote, readNoteById } from '../store/notesStore.ts'
import { matchingParts, readAnswer } from './ask.ts'
import { convertedOf, type Part } from './docling.ts'
import { failPdfNote, finishPdfNote, readPdfDocument, startPdfNote, titleOfFile } from './pdfStore.ts'

const survey = JSON.parse(readFileSync(new URL('../../e2e/fixtures/survey.docling.json', import.meta.url), 'utf8')) as { parts: Part[] }
const golden = JSON.parse(readFileSync(new URL('../../.sdlc/pdf-ingest/golden-data.json', import.meta.url), 'utf8')) as { cases: { id: string; inputs: { question?: string; parts?: unknown } }[] }
const goldenAsks = golden.cases
  .filter(({ inputs }) => typeof inputs.question === 'string' && Array.isArray(inputs.parts))
  .map(({ id, inputs }) => ({ id, question: inputs.question!, parts: inputs.parts as number[] }))

const PARTS: Part[] = [
  { headings: ['1 Introduction'], text: 'Breeding birds at three wetland sites.' },
  { headings: ['3 Results'], text: '| Species | Long Meadow |\n|---|---|\n| Lapwing | 28 |' },
  { headings: ['4 Discussion'], text: 'Lapwing were concentrated at Long Meadow.' },
]

describe('convertedOf', () => {
  test('reads parts, a scan, and refuses anything else', () => {
    expect(convertedOf({ title: ' Survey ', pages: 2, parts: PARTS })).toEqual({ kind: 'parts', title: 'Survey', pages: 2, parts: PARTS })
    expect(convertedOf({ noText: true })).toEqual({ kind: 'notext' })
    expect(() => convertedOf({ parts: [{ headings: 'x', text: 1 }] })).toThrow('Docling printed no parts.')
    expect(() => convertedOf(null)).toThrow()
  })
})

describe('asking Claude', () => {
  // TC-025: stop words never pick a part, and no match sends nothing (D-7, D-8).
  test('sends the parts sharing words with the question, best first, and none when no part does', () => {
    expect(matchingParts(PARTS, 'Where were lapwing concentrated at Long Meadow?')).toEqual([2, 1])
    expect(matchingParts(PARTS, 'zzz')).toEqual([])
    expect(matchingParts(PARTS, 'What were the and how were they?')).toEqual([])
  })

  // TC-025 on the golden document: each case's `parts` input, from golden-data.json.
  test.each(goldenAsks)('$id: "$question" sends parts $parts', ({ question, parts }) => {
    expect(matchingParts(survey.parts, question)).toEqual(parts)
  })

  test("keeps only the part numbers that were sent, and refuses an answer that isn't one", () => {
    expect(readAnswer(JSON.stringify({ structured_output: { answer: ' At Long Meadow. ', parts: [2, 9] } }), [1, 2])).toEqual({ answer: 'At Long Meadow.', parts: [2] })
    expect(readAnswer('not json', [1])).toBeUndefined()
    expect(readAnswer(JSON.stringify({ structured_output: { answer: '', parts: [] } }), [1])).toBeUndefined()
  })
})

describe('PDF notes in the store', () => {
  let folder: string
  let store: Store
  beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), 'commonplace-pdf-test-'))
    store = await Store.open(join(folder, 'test.duckdb'))
  })
  afterEach(() => {
    store.close()
    rmSync(folder, { recursive: true, force: true })
  })

  test('a note starts converting and unread, then holds its parts, and its text is searchable', async () => {
    const { noteId } = await startPdfNote(store, 'field-survey.pdf')
    expect(await readNoteById(store, noteId!)).toMatchObject({ title: 'field-survey', source: 'pdf', read: false, pdfStatus: 'converting' })
    await finishPdfNote(store, noteId!, { kind: 'parts', title: undefined, pages: 2, parts: PARTS })
    expect(await readNoteById(store, noteId!)).toMatchObject({ title: 'field-survey', pdfStatus: 'done' })
    expect((await readNoteById(store, noteId!))?.text).toContain('3 Results\n| Species')
    expect(await readPdfDocument(store, noteId!)).toEqual({ status: 'done', fileName: 'field-survey.pdf', pages: 2, parts: PARTS })
  })

  test('a scan says it has no text', async () => {
    const { noteId } = await startPdfNote(store, 'scan.pdf')
    await finishPdfNote(store, noteId!, { kind: 'notext' })
    expect((await readPdfDocument(store, noteId!))?.status).toBe('notext')
  })

  test('a note deleted while converting stays deleted', async () => {
    const { noteId } = await startPdfNote(store, 'gone.pdf')
    await deleteNote(store, noteId!)
    await finishPdfNote(store, noteId!, { kind: 'parts', title: 'Back?', pages: 1, parts: PARTS })
    expect(await readNoteById(store, noteId!)).toBeUndefined()
    expect(await readPdfDocument(store, noteId!)).toBeUndefined()
  })

  test('a folder path is read once', async () => {
    expect((await startPdfNote(store, 'a.pdf', 'folder-1/a.pdf')).noteId).toBeDefined()
    expect(await startPdfNote(store, 'a.pdf', 'folder-1/a.pdf')).toEqual({})
  })

  // TC-016, spec D-1: a failed folder PDF is not started again.
  test('a folder path whose conversion failed is not read again', async () => {
    const { noteId } = await startPdfNote(store, 'b.pdf', 'folder-1/b.pdf')
    await failPdfNote(store, noteId!)
    expect(await startPdfNote(store, 'b.pdf', 'folder-1/b.pdf')).toEqual({})
  })

  test('the title comes from the file name', () => {
    expect(titleOfFile('Report.PDF')).toBe('Report')
    expect(titleOfFile('.pdf')).toBe('Untitled PDF')
  })
})
