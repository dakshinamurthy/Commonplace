import { LIMITS } from './limits'
import { type Parsed, parseCondition } from './parseCondition'
import { listOf, PLACEHOLDERS, SIGNALS, VERDICTS } from './signals'
import type { ParseResult, ReasonPart, Rule } from './types'

const VERDICT_NAMES = listOf(VERDICTS.keys())
const FILE_KB = LIMITS.fileBytes / 1024
// Every pattern below is anchored or has no quantifier that can match the same text in two ways,
// so none can backtrack badly; the longest line, cell and file are capped as well (F-6, D-21).
const BULLET = /^[-*]\s+`?([^\s`]+)`?/
const PLACEHOLDER = /\{([^{}]*)\}/g
const WHITESPACE = /\s+/

// Reads a rules file: the Signals section (which fields conditions may use) and the decision
// table (Verdict | When | Reason). Everything is parsed into plain values; nothing from the file
// becomes a property name or a code path (M-6). Row 0 is a problem outside the table.
export function parseRules(markdown: string): ParseResult {
  const file = readFile(markdown)
  if (!file.ok) return file
  const { signals, cells } = file
  const rules: Rule[] = []
  for (const [index, row] of cells.entries()) {
    const rule = parseRow(row, signals)
    if (!rule.ok) return failure(index + 1, rule.message)
    if (rule.value.always && index !== cells.length - 1) {
      return failure(index + 1, '"always" must be the last row, so every row after it would never be used')
    }
    rules.push(rule.value)
  }
  const last = rules[rules.length - 1]
  if (!last?.always) return failure(cells.length, 'the last row must be "always" so every set of findings gets a verdict')
  return { ok: true, rules }
}

function failure(row: number, message: string): Refused {
  return { ok: false, error: { row, message } }
}

type Refused = Extract<ParseResult, { ok: false }>

// The file as a whole: within the size limit, with its Signals section and a table within the row limit.
function readFile(markdown: string): Refused | { ok: true; signals: Set<string>; cells: string[][] } {
  if (new TextEncoder().encode(markdown).byteLength > LIMITS.fileBytes) return failure(0, `the file is over the limit of ${FILE_KB} KB`)
  const lines = markdown.split(/\r?\n/)
  const signals = readSignals(lines)
  if (!signals.ok) return failure(0, signals.message)
  const cells = tableRows(lines)
  if (cells.length === 0) return failure(0, 'no decision table found (expected a table with the columns Verdict | When | Reason)')
  if (cells.length > LIMITS.rows) return failure(LIMITS.rows + 1, `the table has more than ${LIMITS.rows} rows (the limit is ${LIMITS.rows})`)
  return { ok: true, signals: signals.value, cells }
}

// The title of a Markdown heading (`#` to `######`, optionally closed with `#`s), read in one
// pass along the line; undefined when the line is not a heading.
function headingTitle(line: string): string | undefined {
  let level = 0
  while (line[level] === '#') level++
  if (level === 0 || level > 6 || !isSpace(line[level])) return undefined
  let end = line.length
  while (end > level && (line[end - 1] === '#' || isSpace(line[end - 1]))) end--
  return line.slice(level, end).trim()
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && character.trim() === ''
}

// The names listed as bullets under the "Signals" heading, each one a field from the fixed list.
function readSignals(lines: string[]): Parsed<Set<string>> {
  const start = lines.findIndex((line) => headingTitle(line)?.toLowerCase() === 'signals')
  if (start === -1) return { ok: false, message: 'no Signals section found (expected a heading "Signals" listing the fields)' }
  const names = new Set<string>()
  for (const line of lines.slice(start + 1)) {
    if (headingTitle(line) !== undefined) break
    const name = BULLET.exec(line)?.[1]
    if (!name) continue
    if (!SIGNALS.has(name)) return { ok: false, message: `Signals lists unknown field "${name}" (expected one of: ${listOf(SIGNALS.keys())})` }
    names.add(name)
  }
  return { ok: true, value: names }
}

// The data rows of the first table whose header is Verdict | When | Reason, as three cells each.
// Reading stops one row past the limit: the caller refuses the table anyway.
function tableRows(lines: string[]): string[][] {
  const header = lines.findIndex((line) => cellsOf(line).map((cell) => cell.toLowerCase()).join('|') === 'verdict|when|reason')
  if (header === -1) return []
  const rows: string[][] = []
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break
    rows.push(cellsOf(line))
    if (rows.length > LIMITS.rows) break
  }
  return rows
}

function cellsOf(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return []
  const inner = trimmed.slice(1)
  return (inner.endsWith('|') ? inner.slice(0, -1) : inner).split('|').map((cell) => cell.trim())
}

const CELL_NAMES = ['Verdict', 'When', 'Reason']

// What is wrong with a row's cells before any of them is read, if anything: the count and the lengths.
function problemWithCells(cells: string[]): string | undefined {
  if (cells.length !== 3) return `expected 3 cells (Verdict | When | Reason), found ${cells.length}`
  const tooLong = cells.findIndex((cell) => cell.length > LIMITS.cellChars)
  if (tooLong === -1) return undefined
  return `the ${CELL_NAMES[tooLong]} cell is ${cells[tooLong]?.length} characters (the limit is ${LIMITS.cellChars})`
}

function parseRow(cells: string[], enabled: ReadonlySet<string>): Parsed<Rule> {
  const problem = problemWithCells(cells)
  if (problem) return { ok: false, message: problem }
  const [verdictCell = '', whenCell = '', reasonCell = ''] = cells
  const verdict = VERDICTS.get(verdictCell)
  if (!verdict) return { ok: false, message: `unknown verdict "${verdictCell}" (expected one of: ${VERDICT_NAMES})` }
  const reason = parseReason(reasonCell, enabled)
  if (!reason.ok) return reason
  if (whenCell === 'always') return { ok: true, value: { verdict, conditions: [], always: true, reason: reason.value } }
  const conditions = parseWhen(whenCell, enabled)
  if (!conditions.ok) return conditions
  return { ok: true, value: { verdict, conditions: conditions.value, always: false, reason: reason.value } }
}

// The conditions of a When cell, which are separated by the word AND. Read word by word.
function conditionSources(cell: string): string[] {
  const sources = ['']
  for (const word of cell.split(WHITESPACE)) {
    if (word === 'AND') sources.push('')
    else sources[sources.length - 1] = `${sources[sources.length - 1]} ${word}`.trim()
  }
  return sources
}

function parseWhen(cell: string, enabled: ReadonlySet<string>): Parsed<Rule['conditions']> {
  if (cell === '') return { ok: false, message: 'the When cell is empty (write conditions joined with AND, or "always")' }
  const sources = conditionSources(cell)
  if (sources.length > LIMITS.conditionsPerRow) {
    return { ok: false, message: `the row has ${sources.length} conditions (the limit is ${LIMITS.conditionsPerRow})` }
  }
  const conditions: Rule['conditions'] = []
  for (const source of sources) {
    const condition = parseCondition(source, enabled)
    if (!condition.ok) return condition
    conditions.push(condition.value)
  }
  return { ok: true, value: conditions }
}

// Text and `{placeholders}`. A placeholder must be one of the known names and its signal listed.
function parseReason(cell: string, enabled: ReadonlySet<string>): Parsed<ReasonPart[]> {
  const parts: ReasonPart[] = []
  let from = 0
  let count = 0
  for (const match of cell.matchAll(PLACEHOLDER)) {
    count++
    if (count > LIMITS.placeholdersPerReason) {
      return { ok: false, message: `the reason has more than ${LIMITS.placeholdersPerReason} placeholders (the limit is ${LIMITS.placeholdersPerReason})` }
    }
    const placeholder = PLACEHOLDERS.get(match[1] ?? '')
    if (!placeholder) return { ok: false, message: `unknown placeholder "{${match[1]}}" (expected one of: ${listOf(PLACEHOLDERS.keys())})` }
    if (!enabled.has(placeholder.needs)) return { ok: false, message: `placeholder "{${match[1]}}" needs "${placeholder.needs}" in the Signals section` }
    if (match.index > from) parts.push({ kind: 'text', text: cell.slice(from, match.index) })
    parts.push({ kind: 'placeholder', name: placeholder.name })
    from = match.index + match[0].length
  }
  if (from < cell.length) parts.push({ kind: 'text', text: cell.slice(from) })
  return { ok: true, value: parts }
}
