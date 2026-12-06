// A part's text as Docling wrote it is Markdown, with each table as a pipe table. The note page shows
// a table as a table (DoD-3), so a part is split into text blocks and table blocks. Nothing is read
// as HTML: every cell is plain text, rendered as text (D-14).

export type Block = { kind: 'text'; text: string } | { kind: 'table'; head: string[]; rows: string[][] }

const isRow = (line: string): boolean => /^\s*\|.*\|\s*$/.test(line)
const isDivider = (line: string): boolean => /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(line)

function cellsOf(line: string): string[] {
  return line.trim().slice(1, -1).split('|').map((cell) => cell.trim())
}

// A table is a header row, a divider, then its rows; anything else is text.
function tableAt(lines: string[], start: number): { block: Block; end: number } | undefined {
  if (!isRow(lines[start]!) || !isDivider(lines[start + 1] ?? '')) return undefined
  let end = start + 2
  while (end < lines.length && isRow(lines[end]!)) end += 1
  return { block: { kind: 'table', head: cellsOf(lines[start]!), rows: lines.slice(start + 2, end).map(cellsOf) }, end }
}

export function blocksOf(text: string): Block[] {
  const lines = text.split('\n')
  const blocks: Block[] = []
  let prose: string[] = []
  const flush = () => {
    if (prose.join('').trim()) blocks.push({ kind: 'text', text: prose.join('\n').trim() })
    prose = []
  }
  for (let at = 0; at < lines.length; ) {
    const table = tableAt(lines, at)
    if (!table) {
      prose.push(lines[at]!)
      at += 1
      continue
    }
    flush()
    blocks.push(table.block)
    at = table.end
  }
  flush()
  return blocks
}
