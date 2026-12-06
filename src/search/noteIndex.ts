import MiniSearch from 'minisearch'
import { listNotes, listPdfTexts, type Note } from '../notes'

export type SearchHit = { note: Note; terms: string[] }

export type SearchIndex = {
  search: (query: string) => SearchHit[]
  // Every note in the index, the most recently captured first.
  all: () => Note[]
  // Adds a note, or replaces the one with the same id (a save).
  upsert: (note: Note) => void
  remove: (id: string) => void
}

// D-5: a MiniSearch index over title, text, tags and URLs. MiniSearch lowercases both the notes and
// the query, so matching ignores case. A title match counts for more than one in the text.
const FIELDS = ['title', 'text', 'tags', 'urls']
const BOOST = { title: 3, tags: 2 }

// The index is rebuilt from the stored notes each time the app loads; nothing is persisted.
export async function buildSearchIndex(): Promise<SearchIndex> {
  const notes = new Map<string, Note>()
  const engine = new MiniSearch<Note>({
    fields: FIELDS,
    extractField: (note, field) => {
      const value = note[field as keyof Note]
      return Array.isArray(value) ? value.join(' ') : value
    },
  })

  function upsert(note: Note): void {
    if (notes.has(note.id)) engine.discard(note.id)
    notes.set(note.id, note)
    engine.add(note)
  }

  function remove(id: string): void {
    if (!notes.delete(id)) return
    engine.discard(id)
  }

  function search(query: string): SearchHit[] {
    if (!query.trim()) return []
    const results = engine.search(query, { prefix: true, combineWith: 'AND', boost: BOOST })
    return results.map((result) => ({ note: notes.get(result.id) as Note, terms: result.terms }))
  }

  function all(): Note[] {
    return [...notes.values()].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
  }

  await addStoredNotes(upsert)
  return { search, all, upsert, remove }
}

// The list cuts PDF text short (design D-3), so the full text is read once more and replaces it:
// search must find words anywhere in a PDF (D-4). Either read failing fails the whole build.
async function addStoredNotes(upsert: (note: Note) => void): Promise<void> {
  const notes = await listNotes()
  const fullTexts = new Map((await listPdfTexts()).map(({ id, text }) => [id, text]))
  for (const note of notes) {
    const text = fullTexts.get(note.id)
    upsert(text === undefined ? note : { ...note, text, textTrimmed: false })
  }
}
