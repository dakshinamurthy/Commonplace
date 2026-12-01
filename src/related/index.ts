// The public face of `related`: pure scoring over notes the caller has already read.
import type { Note } from '../notes'
import { STOP_WORDS } from './stopWords'

export type Suggestion = { note: Note; reason: string }

// D-6 thresholds: a shared tag, or at least this many shared words.
const MIN_SHARED_WORDS = 3
const MAX_SUGGESTIONS = 5
// A long note can share hundreds of words; the reason names the first few.
const MAX_WORDS_IN_REASON = 8

type Match = Suggestion & { isTag: boolean }

// Notes worth linking to `note`, best first: tag matches, then word matches, newer notes first.
// `linkedIds` are the notes already linked with it, in either direction; they are not suggested again.
export function relatedFor(note: Note, notes: Note[], linkedIds: ReadonlySet<string> = new Set()): Suggestion[] {
  const words = wordsOf(note)
  return notes
    .filter((other) => other.id !== note.id && !linkedIds.has(other.id))
    .flatMap((other) => matchOf(note, words, other) ?? [])
    .sort(bestFirst)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ note: other, reason }) => ({ note: other, reason }))
}

function matchOf(note: Note, words: Set<string>, other: Note): Match | undefined {
  const sharedTags = note.tags.filter((tag) => other.tags.includes(tag))
  if (sharedTags.length > 0) return { note: other, reason: `Shared tag: ${sharedTags.join(', ')}`, isTag: true }
  const sharedWords = [...wordsOf(other)].filter((word) => words.has(word)).sort()
  if (sharedWords.length < MIN_SHARED_WORDS) return undefined
  return { note: other, reason: `Shared words: ${sharedWords.slice(0, MAX_WORDS_IN_REASON).join(', ')}`, isTag: false }
}

function bestFirst(a: Match, b: Match): number {
  if (a.isTag !== b.isTag) return a.isTag ? -1 : 1
  return b.note.capturedAt.localeCompare(a.note.capturedAt)
}

// Lowercase words of the title and text, without stop words and single characters.
function wordsOf(note: Note): Set<string> {
  const tokens = `${note.title} ${note.text}`.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return new Set(tokens.filter((token) => token.length > 1 && !STOP_WORDS.has(token)))
}
