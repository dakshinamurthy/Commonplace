// What makes untrusted note text safe to write into a Markdown file (F-3, M-3, CWE-116). Markdown
// tools run code from fenced blocks (Dataview), `<% %>` (Templater) and `{{ }}` (templates), open
// `[[wiki links]]`, and render raw HTML; none of that may come out of OCR text.

import { safeHttpUrl } from '../notes'

// A line that opens a code fence, after optional spaces and block-quote markers.
const FENCE_LINE = /^([ \t]*(?:>[ \t]*)*)(`{3,}|~{3,})/gm

// A link target is only looked at up to this many characters; `safeHttpUrl` refuses anything longer.
const MAX_TARGET_LENGTH = 2048

// For the note body: every `<` becomes `&lt;` (so no autolink `<javascript:...>` survives), runs of
// `[` or `{` are backslash-escaped one by one (so `[[`, `![[` and `{{` never appear), a line-leading
// fence loses its first character's meaning, a link whose target is not http(s) becomes plain text,
// and a code span a viewer would run as a query is turned into plain characters.
export function escapeBody(text: string): string {
  const escaped = text
    .replace(/</g, '&lt;')
    .replace(/\[{2,}/g, (run) => '\\['.repeat(run.length))
    .replace(/\{{2,}/g, (run) => '\\{'.repeat(run.length))
    .replace(FENCE_LINE, (_line, lead: string, fence: string) => `${lead}\\${fence}`)
  return neutraliseQueryPrefixes(neutraliseUnsafeLinks(escaped))
}

// Viewer plugins (Dataview) run a code span whose content starts with `=` (a query) or `$=`
// (JavaScript). Spans are not paired here, because a viewer pairs them per block and a guess would
// differ; instead every backtick run followed by `=` or `$=` (after blanks and block-quote markers,
// which the viewer drops from the content) is written as `&#96;` characters, which are text and
// open no span. A closing backtick before ` = ` is turned too; the text then shows as plain text.
// The backtick is not backslash-escaped, because one already preceded by `\` would turn live.
function neutraliseQueryPrefixes(text: string): string {
  const parts: string[] = []
  let copiedUpTo = 0
  let at = text.indexOf('`')
  while (at !== -1) {
    const runEnd = endOfBackticks(text, at)
    if (startsQuery(text, runEnd)) {
      parts.push(text.slice(copiedUpTo, at), '&#96;'.repeat(runEnd - at))
      copiedUpTo = runEnd
    }
    at = text.indexOf('`', runEnd)
  }
  parts.push(text.slice(copiedUpTo))
  return parts.join('')
}

function endOfBackticks(text: string, from: number): number {
  let at = from
  while (text.charAt(at) === '`') at++
  return at
}

function startsQuery(text: string, from: number): boolean {
  let at = from
  while (at < text.length && (text.charAt(at) === '>' || /\s/.test(text.charAt(at)))) at++
  return text.startsWith('=', at) || text.startsWith('$=', at)
}

// Every `](` (inline link or image) and `]:` (reference definition, which reference-style links
// `[text][ref]` use) is followed by a link target. When that target is not a plain http(s) address
// the `(` or `:` is backslash-escaped, so no link or definition is formed and the text stays
// visible. Prose such as `[note]: see` also gains a backslash; Markdown shows it unchanged. One
// pass, with each target read for at most MAX_TARGET_LENGTH characters, so time grows linearly with
// the text. The target is judged as written, so an entity-encoded scheme (`java&#115;cript:`) is not
// an address and fails, though a viewer would decode it.
function neutraliseUnsafeLinks(text: string): string {
  const parts: string[] = []
  let copiedUpTo = 0
  for (let at = text.indexOf(']'); at !== -1; at = text.indexOf(']', at + 1)) {
    const next = text[at + 1]
    if ((next !== '(' && next !== ':') || hasSafeTarget(text, at + 2)) continue
    parts.push(text.slice(copiedUpTo, at + 1), '\\')
    copiedUpTo = at + 1
  }
  parts.push(text.slice(copiedUpTo))
  return parts.join('')
}

// Whether the link target that starts at `from` (blank space first) is a plain http(s) address.
function hasSafeTarget(text: string, from: number): boolean {
  const start = skipBlank(text, from)
  const target = text.slice(start, targetEnd(text, start))
  return safeHttpUrl(target) !== undefined
}

function isBlank(char: string): boolean {
  return char <= ' ' || char === '\u007f'
}

function skipBlank(text: string, from: number): number {
  const limit = Math.min(text.length, from + MAX_TARGET_LENGTH)
  let at = from
  while (at < limit && isBlank(text.charAt(at))) at++
  return at
}

// A target ends at blank space, at a `)` that closes the link, or after MAX_TARGET_LENGTH characters;
// parentheses inside it must balance and `\` protects the next character (CommonMark).
function targetEnd(text: string, start: number): number {
  const limit = Math.min(text.length, start + MAX_TARGET_LENGTH + 1)
  let depth = 0
  let at = start
  for (; at < limit; at++) {
    const char = text.charAt(at)
    if (isBlank(char)) break
    if (char === '\\') at++
    else if (char === '(') depth++
    else if (char === ')' && depth-- === 0) break
  }
  return Math.min(at, limit)
}

// For the text of a link `[text](file.md)`: the brackets and angle brackets that would end the link
// or start another are escaped, and a line break becomes a space.
export function escapeLinkText(title: string): string {
  return title
    .replace(/\r\n|[\r\n\u2028\u2029]/g, ' ')
    .replace(/[\\[\]]/g, (char) => `\\${char}`)
    .replace(/</g, '&lt;')
}

// For the target of a link: percent-encoded, with the parentheses `encodeURIComponent` leaves alone,
// so a file name can never close the link early.
export function encodeLinkTarget(filename: string): string {
  return encodeURIComponent(filename).replace(/[()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

// One front-matter value (M-3): JSON is valid YAML, and its escapes keep a value on one line. JSON
// leaves U+2028, U+2029 and U+0085 raw, which YAML treats as line breaks, so they are escaped too.
export function frontMatterValue(value: string | string[]): string {
  return JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
}
