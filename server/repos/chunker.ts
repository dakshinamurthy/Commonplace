import type { NewChunk } from './indexDb.ts'
import type { RepoFile } from './files.ts'

// Splits a file into chunks for the index. This first cut (T-002) chunks every file by lines;
// T-003 adds AST chunks for code and heading chunks for docs (design D-4).
export const MAX_CHUNK_LINES = 60
export const MAX_CHUNK_CHARS = 6000

export function lineChunks({ path, text }: RepoFile): NewChunk[] {
  const chunks: NewChunk[] = []
  const add = (startLine: number, endLine: number, body: string) => {
    if (body.trim()) chunks.push({ file: path, startLine, endLine, kind: 'lines', symbol: null, language: 'text', text: body })
  }
  let lines: string[] = []
  let start = 1
  text.split('\n').forEach((line, index) => {
    const number = index + 1
    const full = lines.length >= MAX_CHUNK_LINES || [...lines, line].join('\n').length > MAX_CHUNK_CHARS
    if (lines.length > 0 && full) {
      add(start, number - 1, lines.join('\n'))
      lines = []
      start = number
    }
    if (line.length <= MAX_CHUNK_CHARS) return void lines.push(line)
    for (const piece of pieces(line)) add(number, number, piece) // a line over the limit gets chunks of its own
    start = number + 1
  })
  add(start, start + lines.length - 1, lines.join('\n'))
  return chunks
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
