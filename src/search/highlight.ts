export type Segment = { text: string; match: boolean }

// Splits `text` into the parts that match one of `terms` (ignoring case) and the parts between, so
// a screen can wrap the matches in `<mark>` as React elements. The text is never turned into
// markup, and a term is matched as plain text (security review: highlighting without string replace).
export function highlightSegments(text: string, terms: string[]): Segment[] {
  const wanted = terms.map((term) => term.toLowerCase()).filter(Boolean)
  const segments: Segment[] = []
  const lower = text.toLowerCase()
  // Lowercasing can change the length of a few characters, so offsets are only trusted when it didn't.
  const sameLength = lower.length === text.length
  let start = 0
  let cursor = 0
  while (sameLength && cursor < text.length) {
    const end = matchEnd(lower, cursor, wanted)
    if (end === cursor) {
      cursor += 1
      continue
    }
    if (cursor > start) segments.push({ text: text.slice(start, cursor), match: false })
    segments.push({ text: text.slice(cursor, end), match: true })
    start = cursor = end
  }
  if (start < text.length) segments.push({ text: text.slice(start), match: false })
  return segments
}

// Where the longest term that starts at `at` ends, or `at` when none does.
function matchEnd(lower: string, at: number, terms: string[]): number {
  let end = at
  for (const term of terms) {
    if (lower.startsWith(term, at)) end = Math.max(end, at + term.length)
  }
  return end
}
