import { describe, expect, it } from 'vitest'
import { LIMITS, parseRules } from './index'

const SIGNALS = ['goal', 'reviewed', 'segment', 'reference', 'addedValue', 'offGoal']

// A rules file with every signal listed, then the given table rows (and optional extra text).
function file(rows: string[], extra: string[] = []): string {
  return [
    '# Rules',
    '## Signals',
    ...SIGNALS.map((name) => `- \`${name}\` — something`),
    ...extra,
    '## Table',
    '| Verdict | When | Reason |',
    '|---|---|---|',
    ...rows,
  ].join('\n')
}

const ALWAYS = '| Skip | always | Nothing here. |'

function errorOf(markdown: string) {
  const result = parseRules(markdown)
  if (result.ok) throw new Error('expected the rules to be refused')
  return result.error
}

// TC-SEC-006 (F-6, M-6, D-21): the limits on a rules file, each checked at the line and just past it.
describe('rules file limits', () => {
  it('refuses a file over 256 KB and accepts one at the limit', () => {
    const padding = (bytes: number) => ['', ...[`<!-- ${'x'.repeat(bytes)} -->`]]
    const base = file([ALWAYS])
    const room = LIMITS.fileBytes - new TextEncoder().encode(base).length - 12

    expect(parseRules(file([ALWAYS], padding(room))).ok).toBe(true)
    const error = errorOf(file([ALWAYS], padding(room + 100)))
    expect(error).toEqual({ row: 0, message: 'the file is over the limit of 256 KB' })
  })

  it('refuses a table of 201 rows at row 201 and accepts 200', () => {
    const rows = (count: number) => [...Array.from({ length: count - 1 }, () => '| Watch | addedValue = high | Good. |'), ALWAYS]

    expect(parseRules(file(rows(200))).ok).toBe(true)
    expect(errorOf(file(rows(201)))).toEqual({ row: 201, message: 'the table has more than 200 rows (the limit is 200)' })
  })

  it('refuses a cell over 500 characters and accepts one of 500', () => {
    const reason = (length: number) => `| Skip | always | ${'a'.repeat(length)} |`

    expect(parseRules(file([reason(500)])).ok).toBe(true)
    expect(errorOf(file([reason(501)]))).toEqual({ row: 1, message: 'the Reason cell is 501 characters (the limit is 500)' })
  })

  it('refuses a When cell over 500 characters, by name', () => {
    const when = `addedValue = high AND ${'offGoal = true AND '.repeat(30)}offGoal = true`

    const error = errorOf(file([`| Watch | ${when} | Good. |`, ALWAYS]))

    expect(error.row).toBe(1)
    expect(error.message).toMatch(/^the When cell is \d+ characters \(the limit is 500\)$/)
  })

  it('refuses more than 10 conditions in a row and accepts 10', () => {
    const when = (count: number) => Array.from({ length: count }, () => 'offGoal = true').join(' AND ')

    expect(parseRules(file([`| Watch | ${when(10)} | Good. |`, ALWAYS])).ok).toBe(true)
    expect(errorOf(file([`| Watch | ${when(11)} | Good. |`, ALWAYS]))).toEqual({ row: 1, message: 'the row has 11 conditions (the limit is 10)' })
  })

  it('refuses more than 50 placeholders in a reason and accepts 50', () => {
    const reason = (count: number) => '{goal}'.repeat(count)

    expect(parseRules(file([`| Skip | always | ${reason(50)} |`])).ok).toBe(true)
    expect(errorOf(file([`| Skip | always | ${reason(51)} |`])).message).toBe('the reason has more than 50 placeholders (the limit is 50)')
  })
})

// TC-SEC-006 (CWE-1321): a name from the file is only ever looked up in a fixed list, so these
// are unknown fields, never properties that reach an object.
describe('hostile field names', () => {
  it.each(['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty'])('refuses %s in a condition', (name) => {
    const error = errorOf(file([`| Watch | ${name} = true | Good. |`, ALWAYS]))

    expect(error.row).toBe(1)
    expect(error.message).toBe(`unknown field "${name}" (expected one of: goal, reviewed, segment, reference, addedValue, offGoal)`)
  })

  it.each(['__proto__', 'constructor', 'prototype'])('refuses %s in a "has" condition and as a placeholder', (name) => {
    expect(errorOf(file([`| Watch | ${name} has start | Good. |`, ALWAYS])).message).toContain(`unknown field "${name}"`)
    expect(errorOf(file([`| Skip | always | See {${name}}. |`])).message).toContain(`unknown placeholder "{${name}}"`)
  })

  it.each(['__proto__', 'constructor', 'prototype'])('refuses %s in the Signals section', (name) => {
    const error = errorOf(file([ALWAYS], [`- \`${name}\` — nope`]))

    expect(error.row).toBe(0)
    expect(error.message).toContain(`Signals lists unknown field "${name}"`)
  })

  it('refuses an unknown field', () => {
    expect(errorOf(file([`| Watch | mood = good | Good. |`, ALWAYS])).message).toContain('unknown field "mood"')
  })
})

// F-6, D-21: no line of a file can make the parser slow. Long runs of the characters the old
// patterns backtracked on still parse in well under a second.
describe('parsing time', () => {
  it('reads a When cell of 100,000 spaces, and other long odd lines, quickly', () => {
    const lines = [`# ${' '.repeat(30000)}x`, `#\t${' #'.repeat(5000)}`, `|${' '.repeat(5000)}|`, `a${' '.repeat(5000)}x`]
    const rows = [`| Watch | offGoal = true${' '.repeat(100000)}x | Good. |`, ALWAYS]

    const started = performance.now()
    parseRules(file(rows, lines))
    parseRules(lines.join('\n'))

    expect(performance.now() - started).toBeLessThan(500)
  })
})
