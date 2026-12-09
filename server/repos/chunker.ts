import type { NewChunk } from './indexDb.ts'
import type { RepoFile } from './files.ts'

// Text chunking for the index (design D-4): Markdown by heading, other text by about 60 lines cut
// at blank lines, and any span over the size limits split by lines. Code goes through the AST
// chunker (astChunker.ts), which uses the splitting here for big functions and the gaps between them.
export const MAX_CHUNK_LINES = 150 // a function or section longer than this is split (security F-3)
export const MAX_CHUNK_CHARS = 6000
export const TEXT_CHUNK_LINES = 60
// Text chunks are cut at the first blank line once this long, and at TEXT_CHUNK_LINES regardless.
const BLANK_CUT_FROM = 40

type Shape = Pick<NewChunk, 'kind' | 'symbol' | 'language'>

// A span of a file's lines, 1-based and inclusive, as one chunk shape.
export interface Span extends Shape {
  startLine: number
  endLine: number
  calls: Array<{ line: number; name: string }>
}

// Splits a span into chunks of at most `maxLines` lines and MAX_CHUNK_CHARS characters; a single
// line over the character limit is hard-split on code points (F-3, F-14). Each piece keeps the calls on its lines.
export function spanChunks(file: string, lines: string[], span: Span, maxLines = MAX_CHUNK_LINES): NewChunk[] {
  const chunks: NewChunk[] = []
  const add = (startLine: number, endLine: number, text: string) => {
    if (!text.trim()) return
    const calls = [...new Set(span.calls.filter((c) => c.line >= startLine && c.line <= endLine).map((c) => c.name))]
    chunks.push({ file, startLine, endLine, kind: span.kind, symbol: span.symbol, language: span.language, text, calls })
  }
  let start = span.startLine
  let piece: string[] = []
  for (let number = span.startLine; number <= span.endLine; number++) {
    const line = lines[number - 1] ?? ''
    if (piece.length > 0 && (piece.length >= maxLines || charsWith(piece, line) > MAX_CHUNK_CHARS)) {
      add(start, number - 1, piece.join('\n'))
      piece = []
      start = number
    }
    if (line.length <= MAX_CHUNK_CHARS) {
      piece.push(line)
      continue
    }
    for (const part of pieces(line)) add(number, number, part) // a line over the limit gets chunks of its own
    start = number + 1
  }
  add(start, start + piece.length - 1, piece.join('\n'))
  return chunks
}

// Plain text: about 60 lines a chunk, cut at a blank line where there is one.
export function lineChunks({ path, text }: RepoFile, language = 'text', from = 1, to?: number): NewChunk[] {
  const lines = text.split('\n')
  const last = to ?? lines.length
  const chunks: NewChunk[] = []
  let start = from
  for (let number = from; number <= last; number++) {
    const length = number - start + 1
    const blank = !lines[number - 1]?.trim()
    if (number === last || length >= TEXT_CHUNK_LINES || (blank && length >= BLANK_CUT_FROM)) {
      chunks.push(...spanChunks(path, lines, { kind: 'lines', symbol: null, language, startLine: start, endLine: number, calls: [] }))
      start = number + 1
    }
  }
  return chunks
}

// Markdown: one section per heading (text before the first heading is a section of its own),
// headings inside fenced code ignored; a long section is split by lines.
export function markdownChunks({ path, text }: RepoFile): NewChunk[] {
  const lines = text.split('\n')
  const sections: Span[] = [section(1, null)]
  for (const { line, title } of headings(lines)) {
    if (line === 1) sections[0] = section(1, title)
    else sections.push(section(line, title))
  }
  sections.forEach((span, index) => { span.endLine = (sections[index + 1]?.startLine ?? lines.length + 1) - 1 })
  return sections.flatMap((span) => spanChunks(path, lines, span))
}

const ATX = /^ {0,3}#{1,6}(?:\s+(.*?))?(?:\s+#+)?\s*$/
const UNDERLINE = /^ {0,3}(=+|-+)\s*$/
const FENCE = /^\s*(```|~~~)/

// Headings as CommonMark reads them: `#` lines with up to three spaces of indent and optional
// closing hashes, and underlined (setext) headings, which older READMEs use. A `---` after a blank
// line is a rule, and YAML front matter between `---` lines at the top is skipped.
function headings(lines: string[]): Heading[] {
  const found: Heading[] = []
  let fenced = false
  for (let index = frontMatterEnd(lines); index < lines.length; index++) {
    if (FENCE.test(lines[index] ?? '')) fenced = !fenced
    const heading = fenced ? null : headingAt(lines, index)
    if (heading) found.push(heading)
  }
  return found
}

interface Heading { line: number; title: string | null }

// The heading that line `index` (0-based) ends, if any; an underline's heading starts a line above.
function headingAt(lines: string[], index: number): Heading | null {
  const line = lines[index] ?? ''
  const atx = ATX.exec(line)
  if (atx) return { line: index + 1, title: atx[1]?.trim() || null }
  if (UNDERLINE.test(line) && isParagraphLine(lines[index - 1])) return { line: index, title: (lines[index - 1] ?? '').trim() }
  return null
}

function isParagraphLine(line: string | undefined): boolean {
  return !!line?.trim() && !ATX.test(line) && !FENCE.test(line) && !UNDERLINE.test(line)
}

// The index of the first line after YAML front matter, or 0 when there is none.
function frontMatterEnd(lines: string[]): number {
  if (lines[0]?.trim() !== '---') return 0
  const close = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  return close < 0 ? 0 : close + 1
}

function section(startLine: number, title: string | null): Span {
  return { kind: 'section', symbol: title ? title.slice(0, 200) : null, language: 'markdown', startLine, endLine: startLine, calls: [] }
}

function charsWith(piece: string[], line: string): number {
  return piece.reduce((sum, text) => sum + text.length + 1, 0) + line.length
}

// A line over the chunk limit, cut on code-point boundaries so no character is split (F-14).
function pieces(line: string): string[] {
  const cut: string[] = []
  let piece = ''
  for (const point of line) {
    if (piece.length + point.length > MAX_CHUNK_CHARS) {
      cut.push(piece)
      piece = ''
    }
    piece += point
  }
  return [...cut, piece]
}
