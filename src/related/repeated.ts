import type { Note } from '../notes'
import { wordsOf } from './words'

// D-6: a draft repeats a note when their word sets overlap at least 3 in 5 (Jaccard 0.6).
const MIN_OVERLAP = { shared: 3, union: 5 }

// The kept note a draft most repeats, or undefined. Compared on integers (shared x 5 >= union x 3),
// so exactly 0.60 is flagged without floating-point doubt.
export function findRepeated(draft: Pick<Note, 'title' | 'text'>, notes: Note[]): Note | undefined {
  const draftWords = wordsOf(draft)
  let best: { note: Note; score: number } | undefined
  for (const note of notes) {
    const noteWords = wordsOf(note)
    const shared = [...noteWords].filter((word) => draftWords.has(word)).length
    const union = draftWords.size + noteWords.size - shared
    if (shared === 0 || shared * MIN_OVERLAP.union < union * MIN_OVERLAP.shared) continue
    const score = shared / union
    if (!best || score > best.score) best = { note, score }
  }
  return best?.note
}
