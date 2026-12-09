import type { Store } from '../store/database.ts'
import { STOP_WORDS } from '../pdf/stopWords.ts'

// Picks the notes a question or topic is answered from: BM25 over every note's title, tags and
// text (a PDF note's body is its extracted text). In memory rather than DuckDB's `fts`, which must
// be downloaded once and rebuilt after every edit (repos D-5); a personal collection of a few
// thousand notes scores in well under a second, inside DoD 5's ~20 s.

export type SourceNote = { id: string; title: string; source: string; text: string }

export const TOP_NOTES = 8
// Caps what one note can put on stdin, so a long PDF can't make a huge paid run (as pdf/ask.ts).
export const MAX_NOTE_CHARS = 6000
const K1 = 1.2
const B = 0.75
// Title and tags say what a note is about more than any one word of its body does.
const TITLE_WEIGHT = 3

const NOTES = `
SELECT n.id, n.title, n.source, n.body, coalesce(string_agg(t.tag, ' '), '') AS tags
FROM note n LEFT JOIN note_tag t ON t.note_id = n.id
GROUP BY n.id, n.title, n.source, n.body`

export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((word) => !STOP_WORDS.has(word))
}

type Scored = { note: SourceNote; words: string[] }

// The best-matching notes, best first; none when no note shares a word with the query.
export async function retrieveNotes(store: Store, query: string, limit = TOP_NOTES): Promise<SourceNote[]> {
  const rows = await store.transaction((tx) => tx.rows(NOTES))
  const docs: Scored[] = rows.map((row) => {
    const note = { id: String(row.id), title: String(row.title), source: String(row.source), text: String(row.body) }
    const heading = wordsOf(`${note.title} ${String(row.tags)}`)
    return { note, words: [...Array<string[]>(TITLE_WEIGHT).fill(heading).flat(), ...wordsOf(note.text)] }
  })
  return rank(docs, [...new Set(wordsOf(query))], limit)
}

export function rank(docs: Scored[], terms: string[], limit: number): SourceNote[] {
  if (docs.length === 0 || terms.length === 0) return []
  const average = docs.reduce((sum, doc) => sum + doc.words.length, 0) / docs.length || 1
  const idf = new Map(terms.map((term) => [term, inverseFrequency(docs, term)]))
  return docs
    .map((doc) => ({ doc, score: score(doc.words, terms, idf, average) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ doc }) => ({ ...doc.note, text: doc.note.text.slice(0, MAX_NOTE_CHARS) }))
}

function inverseFrequency(docs: Scored[], term: string): number {
  const having = docs.filter((doc) => doc.words.includes(term)).length
  return Math.log(1 + (docs.length - having + 0.5) / (having + 0.5))
}

function score(words: string[], terms: string[], idf: Map<string, number>, average: number): number {
  return terms.reduce((sum, term) => {
    const count = words.filter((word) => word === term).length
    if (count === 0) return sum
    return sum + idf.get(term)! * ((count * (K1 + 1)) / (count + K1 * (1 - B + (B * words.length) / average)))
  }, 0)
}
