import type { Note } from '../notes'
import { STOP_WORDS } from './stopWords'

// Lowercase words of the title and text, without stop words and single characters (D-6). Shared by
// related suggestions and the repeated-idea check, so both mean the same by "the same words".
export function wordsOf(note: Pick<Note, 'title' | 'text'>): Set<string> {
  const tokens = `${note.title} ${note.text}`.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return new Set(tokens.filter((token) => token.length > 1 && !STOP_WORDS.has(token)))
}
