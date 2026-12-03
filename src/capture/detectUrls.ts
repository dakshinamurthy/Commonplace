import { safeHttpUrl } from '../notes'

const MAX_URLS = 100 // what a note may hold (M-12)
const MAX_FOUND = 1000 // links shown in one note's text; bounds the work on hostile text (M-7)

// `https?://` followed by anything (even nothing) that is not white space or a quote. One pass over the text, and
// nothing after the character class, so the regex cannot backtrack (M-7).
const URL_PATTERN = /https?:\/\/[^\s<>"'`]*/gi
const SENTENCE_END = '.,;:!?'
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

export type FoundUrl = { start: number; end: number; href: string }

// The http(s) addresses in OCR text, normalised, each once, in the order they appear (R-002).
export function detectUrls(text: string): string[] {
  const found = new Set<string>()
  for (const url of findUrls(text)) {
    found.add(url.href)
    if (found.size === MAX_URLS) break
  }
  return [...found]
}

// Every address in the text with where it sits, so a note can show it as a link in place. Anything
// that `safeHttpUrl` refuses (credentials, too long, no host) is left out, so every `href` is safe
// to store and to use as a link (M-7, ADR 0006). Home pages are left out too: a bare site such as
// x.com says nothing about what the screenshot was showing.
export function findUrls(text: string): FoundUrl[] {
  const found: FoundUrl[] = []
  let consumed = 0
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index < consumed) continue // already joined onto the address before it
    const { candidate, end } = joinWrapped(text, match[0], match.index + match[0].length)
    consumed = end
    const trimmed = trimEnd(candidate)
    const href = safeHttpUrl(trimmed)
    if (!href || isHomePage(href)) continue
    found.push({ start: match.index, end: end - (candidate.length - trimmed.length), href })
    if (found.length === MAX_FOUND) break
  }
  return found
}

// OCR breaks a long address where the screenshot's line wraps. An address that stops at `://`, a
// `/`, or a query or slug character (`? = & # -`) right before a line break continues on the next
// line when that line starts with something that can only be the rest of an address: a path
// (contains `/`), an id (all digits), or one run of address characters with a `-`, `_`, `.`, `=`,
// `&` or `%` in it (a slug, a file name, a query). A plain word such as "Then" is never joined.
// After a bare scheme anything counts, since `https://` alone is never an address.
// The break may carry spaces, indentation and at most one blank line (OCR adds them); a second
// blank line ends a paragraph, so nothing after it is joined.
const LINE_BREAK = /[ \t]*\r?\n(?:[ \t]*\r?\n)?[ \t]*/y
const NEXT_TOKEN = /[^\s<>"'`]+/y

function joinWrapped(text: string, candidate: string, end: number): { candidate: string; end: number } {
  if (!/[/?=&#-]$/.test(candidate)) return { candidate, end }
  LINE_BREAK.lastIndex = end
  if (!LINE_BREAK.exec(text)) return { candidate, end }
  NEXT_TOKEN.lastIndex = LINE_BREAK.lastIndex
  const next = NEXT_TOKEN.exec(text)?.[0]
  if (!next || !continuesAddress(candidate, next)) return { candidate, end }
  return { candidate: candidate + next, end: NEXT_TOKEN.lastIndex }
}

const ADDRESS_PART = /^[\w\-.~%!$&'()*+,;=:@/?#]+$/

function continuesAddress(candidate: string, next: string): boolean {
  if (candidate.endsWith('://')) return true
  if (next.includes('/') || /^\d+$/.test(next)) return true
  return ADDRESS_PART.test(next) && /[-_.=&%]/.test(next)
}

export function isHomePage(href: string): boolean {
  const url = new URL(href)
  return url.pathname === '/' && url.search === '' && url.hash === ''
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
