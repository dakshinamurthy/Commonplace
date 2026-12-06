import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { finishPdfNote, startPdfNote } from '../../server/pdf/pdfStore.ts'
import type { Store } from '../../server/store/database.ts'
import { type Attachment, getNote, keepDraft, type Note, type NoteEdits, saveDraft } from '../notes'
import { startTestStore } from '../notes/testStore'
import { buildSearchIndex, highlightSegments } from './index'

// A kept note, made the way the app makes one: a draft that Keep turns into a note.
async function keepNote(draftId: string, edits: Partial<NoteEdits>, capturedAt = '2026-12-01T10:00:00.000Z'): Promise<string> {
  const attachment: Attachment = { id: `a-${draftId}`, data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
  await saveDraft({ id: draftId, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt }, attachment)
  const kept = await keepDraft(draftId, { title: 'Untitled note', text: '', tags: [], urls: [], ...edits })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

async function titlesFound(query: string, index: Awaited<ReturnType<typeof buildSearchIndex>>): Promise<string[]> {
  return index.search(query).map((hit) => hit.note.title)
}

let stopStore: () => Promise<void>

afterEach(() => stopStore())

beforeEach(async () => {
  stopStore = await startTestStore()
})

// TC-023 (R-006): "agent" in a title, the text, a tag and a URL are all found by `aGeNt`, ranked.
describe('TC-023 search', () => {
  async function agentNotes() {
    await keepNote('d1', { title: 'Reading list', text: 'A talk about every agent I saw' })
    await keepNote('d2', { title: 'Agent guide', text: 'Setup steps' })
    await keepNote('d3', { title: 'Misc', tags: ['agents'] })
    await keepNote('d4', { title: 'Links', urls: ['https://example.com/agent'] })
    await keepNote('d5', { title: 'Groceries', text: 'milk and eggs', tags: ['home'] })
    return buildSearchIndex()
  }

  it('finds the title, text, tag and URL matches whatever the case, and only those', async () => {
    const index = await agentNotes()

    const found = await titlesFound('aGeNt', index)

    expect([...found].sort()).toEqual(['Agent guide', 'Links', 'Misc', 'Reading list'])
  })

  it('ranks the note with the word in its title first', async () => {
    const index = await agentNotes()

    expect((await titlesFound('AGENT', index))[0]).toBe('Agent guide')
  })

  it('finds a note by the start of a word, so results appear while typing', async () => {
    const index = await agentNotes()

    expect(await titlesFound('gro', index)).toEqual(['Groceries'])
  })

  it('needs every word of the query, in any order', async () => {
    const index = await agentNotes()

    expect(await titlesFound('eggs milk', index)).toEqual(['Groceries'])
    expect(await titlesFound('eggs agent', index)).toEqual([])
  })

  it('finds nothing for an empty or blank query, and for a word no note has', async () => {
    const index = await agentNotes()

    expect(index.search('')).toEqual([])
    expect(index.search('   ')).toEqual([])
    expect(index.search('zebra')).toEqual([])
  })

  it('reports the words that matched, for highlighting', async () => {
    const index = await agentNotes()

    const hit = index.search('agen').find((candidate) => candidate.note.title === 'Agent guide')

    expect(hit?.terms).toEqual(['agent'])
  })
})

describe('the index follows the notes (D-5)', () => {
  it('is built from the notes already stored when it loads', async () => {
    await keepNote('d1', { title: 'Older' }, '2026-12-01T09:00:00.000Z')
    await keepNote('d2', { title: 'Newer' }, '2026-12-01T11:00:00.000Z')

    const index = await buildSearchIndex()

    expect(index.all().map((note) => note.title)).toEqual(['Newer', 'Older'])
  })

  it('finds a saved note after upsert, and finds an edited note by its new words only', async () => {
    const id = await keepNote('d1', { title: 'Agent guide' })
    const index = await buildSearchIndex()
    const stored = index.all().find((note) => note.id === id) as Note

    index.upsert({ ...stored, title: 'Prompt cookbook' })

    expect(await titlesFound('agent', index)).toEqual([])
    expect(await titlesFound('cookbook', index)).toEqual(['Prompt cookbook'])
    expect(index.all()).toHaveLength(1)
  })

  it('adds a note kept after the index was built', async () => {
    const index = await buildSearchIndex()
    const id = await keepNote('d1', { title: 'Late arrival' })

    index.upsert((await getNote(id)) as Note)

    expect(await titlesFound('arrival', index)).toEqual(['Late arrival'])
  })

  it('stops finding a note after remove', async () => {
    const id = await keepNote('d1', { title: 'Agent guide' })
    const index = await buildSearchIndex()

    index.remove(id)

    expect(await titlesFound('agent', index)).toEqual([])
    expect(index.all()).toEqual([])
  })

  it('ignores remove for a note it never had', async () => {
    const index = await buildSearchIndex()

    expect(() => index.remove('missing')).not.toThrow()
  })
})

// Security review: highlighting uses React elements, not string replace, so the segments carry
// the text as it is and a hostile title is never turned into markup.
describe('highlightSegments', () => {
  it('splits the text around each match and keeps the original case', () => {
    expect(highlightSegments('Agent guide for agents', ['agent'])).toEqual([
      { text: 'Agent', match: true },
      { text: ' guide for ', match: false },
      { text: 'agent', match: true },
      { text: 's', match: false },
    ])
  })

  it('returns the whole text as one plain segment when nothing matches or there are no terms', () => {
    expect(highlightSegments('Agent guide', ['zebra'])).toEqual([{ text: 'Agent guide', match: false }])
    expect(highlightSegments('Agent guide', [])).toEqual([{ text: 'Agent guide', match: false }])
  })

  it('treats terms as plain text, not as a pattern', () => {
    expect(highlightSegments('a.b and axb', ['a.b'])).toEqual([
      { text: 'a.b', match: true },
      { text: ' and axb', match: false },
    ])
  })

  it('keeps markup in the text as text', () => {
    const hostile = '<img src=x onerror=alert(1)> agent'

    const segments = highlightSegments(hostile, ['agent'])

    expect(segments.map((segment) => segment.text).join('')).toBe(hostile)
    expect(segments.filter((segment) => segment.match)).toEqual([{ text: 'agent', match: true }])
  })

  it('returns no segments for empty text', () => {
    expect(highlightSegments('', ['agent'])).toEqual([])
  })
})

// TC-039 (R-008, design D-4): the list carries 300 characters of a PDF; the index holds all of it.
describe('TC-039 PDF notes in the index', () => {
  let store: Store
  beforeEach(async () => {
    await stopStore()
    stopStore = await startTestStore((opened) => (store = opened))
  })

  async function pdfNote(text: string): Promise<string> {
    const { noteId } = await startPdfNote(store, 'survey.pdf')
    await finishPdfNote(store, noteId!, { kind: 'parts', title: undefined, pages: 1, parts: [{ headings: [], text }] })
    return noteId!
  }

  it('finds a word that comes only after the first 300 characters', async () => {
    const id = await pdfNote(`${'Breeding birds at three wetland sites. '.repeat(10)}Lapwing were concentrated at Long Meadow.`)

    const index = await buildSearchIndex()

    expect(index.search('concentrated').map((hit) => hit.note.id)).toEqual([id])
    expect(index.all()[0]!.text).toContain('concentrated')
  })

  it('fails to build when the full text cannot be read', async () => {
    await pdfNote('Lapwing')
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => (input.endsWith('/notes/pdf-text') ? Promise.resolve(new Response('{}', { status: 500 })) : realFetch(input, init)))

    await expect(buildSearchIndex()).rejects.toThrow('The store answered 500 to GET /notes/pdf-text.')
  })
})
