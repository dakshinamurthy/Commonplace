import { type Parsed, parseCondition } from './parseCondition'
import { listOf, PLACEHOLDERS, SIGNALS, VERDICTS } from './signals'
import type { ParseResult, ReasonPart, Rule } from './types'

const VERDICT_NAMES = listOf(VERDICTS.keys())
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/
const BULLET = /^[-*]\s+`?([^\s`]+)`?/
const PLACEHOLDER = /\{([^{}]*)\}/g

// Reads a rules file: the Signals section (which fields conditions may use) and the decision
// table (Verdict | When | Reason). Everything is parsed into plain values; nothing from the file
// becomes a property name or a code path (M-6). Row 0 is a problem outside the table.
export function parseRules(markdown: string): ParseResult {
  const lines = markdown.split(/\r?\n/)
  const signals = readSignals(lines)
  if (!signals.ok) return failure(0, signals.message)
  const cells = tableRows(lines)
  if (cells.length === 0) return failure(0, 'no decision table found (expected a table with the columns Verdict | When | Reason)')

  const rules: Rule[] = []
  for (const [index, row] of cells.entries()) {
    const rule = parseRow(row, signals.value)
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

function failure(row: number, message: string): ParseResult {
  return { ok: false, error: { row, message } }
}

// The names listed as bullets under the "Signals" heading, each one a field from the fixed list.
function readSignals(lines: string[]): Parsed<Set<string>> {
  const start = lines.findIndex((line) => HEADING.exec(line)?.[1]?.toLowerCase() === 'signals')
  if (start === -1) return { ok: false, message: 'no Signals section found (expected a heading "Signals" listing the fields)' }
  const names = new Set<string>()
  for (const line of lines.slice(start + 1)) {
    if (HEADING.test(line)) break
    const name = BULLET.exec(line)?.[1]
    if (!name) continue
    if (!SIGNALS.has(name)) return { ok: false, message: `Signals lists unknown field "${name}" (expected one of: ${listOf(SIGNALS.keys())})` }
    names.add(name)
  }
  return { ok: true, value: names }
}

// The data rows of the first table whose header is Verdict | When | Reason, as three cells each.
function tableRows(lines: string[]): string[][] {
  const header = lines.findIndex((line) => cellsOf(line).map((cell) => cell.toLowerCase()).join('|') === 'verdict|when|reason')
  if (header === -1) return []
  const rows: string[][] = []
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break
    rows.push(cellsOf(line))
  }
  return rows
}

function cellsOf(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return []
  return trimmed.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
}

function parseRow(cells: string[], enabled: ReadonlySet<string>): Parsed<Rule> {
  const [verdictCell, whenCell, reasonCell] = cells
  if (cells.length !== 3 || verdictCell === undefined || whenCell === undefined || reasonCell === undefined) {
    return { ok: false, message: `expected 3 cells (Verdict | When | Reason), found ${cells.length}` }
  }
  const verdict = VERDICTS.get(verdictCell)
  if (!verdict) return { ok: false, message: `unknown verdict "${verdictCell}" (expected one of: ${VERDICT_NAMES})` }
  const reason = parseReason(reasonCell, enabled)
  if (!reason.ok) return reason
  if (whenCell === 'always') return { ok: true, value: { verdict, conditions: [], always: true, reason: reason.value } }
  const conditions = parseWhen(whenCell, enabled)
  if (!conditions.ok) return conditions
  return { ok: true, value: { verdict, conditions: conditions.value, always: false, reason: reason.value } }
}

function parseWhen(cell: string, enabled: ReadonlySet<string>): Parsed<Rule['conditions']> {
  if (cell === '') return { ok: false, message: 'the When cell is empty (write conditions joined with AND, or "always")' }
  const conditions: Rule['conditions'] = []
  for (const source of cell.split(/\s+AND\s+/)) {
    const condition = parseCondition(source.trim(), enabled)
    if (!condition.ok) return condition
    conditions.push(condition.value)
  }
  return { ok: true, value: conditions }
}

// Text and `{placeholders}`. A placeholder must be one of the known names and its signal listed.
function parseReason(cell: string, enabled: ReadonlySet<string>): Parsed<ReasonPart[]> {
  const parts: ReasonPart[] = []
  let from = 0
  for (const match of cell.matchAll(PLACEHOLDER)) {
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
