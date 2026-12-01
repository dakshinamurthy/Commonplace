import { safeHttpUrl } from '../notes'

const MAX_URLS = 100 // what a note may hold (M-12)

// `https?://` followed by anything that is not white space or a quote. One pass over the text, and
// nothing after the character class, so the regex cannot backtrack (M-7).
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi
const SENTENCE_END = '.,;:!?'
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

// The http(s) addresses in OCR text, normalised, each once, in the order they appear. Anything that
// `safeHttpUrl` refuses (credentials, too long, no host) is left out, so every address returned is
// safe to store and to use as an `href` (R-002, M-7, ADR 0006).
export function detectUrls(text: string): string[] {
  const found = new Set<string>()
  for (const match of text.matchAll(URL_PATTERN)) {
    const href = safeHttpUrl(trimEnd(match[0]))
    if (href) found.add(href)
    if (found.size === MAX_URLS) break
  }
  return [...found]
}

// Drops what sentences put after an address: full stops, commas and so on, and a closing bracket
// that has no opening bracket inside the address. The brackets are tallied once, so this is one
// pass over the candidate however many closers it ends in.
function trimEnd(candidate: string): string {
  const tally = new Map<string, number>()
  for (const char of candidate) tally.set(char, (tally.get(char) ?? 0) + 1)
  let end = candidate.length
  while (end > 0) {
    const last = candidate.charAt(end - 1)
    const opener = CLOSERS[last]
    if (SENTENCE_END.includes(last)) end--
    else if (opener && (tally.get(last) ?? 0) > (tally.get(opener) ?? 0)) {
      tally.set(last, (tally.get(last) ?? 0) - 1)
      end--
    } else break
  }
  return candidate.slice(0, end)
}
