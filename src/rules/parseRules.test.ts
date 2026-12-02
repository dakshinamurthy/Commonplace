import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classify, parseRules, type RuleFindings } from './index'

const DEFAULT_RULES_MD = readFileSync('public/rules/viewing-rules.md', 'utf8')
const BASE: RuleFindings = { goal: 'g', reviewed: 'transcript', offGoal: false, claims: [] }

// A minimal rules file: every signal listed, then the given table rows.
function file(rows: string[], signals = ['goal', 'reviewed', 'segment', 'reference', 'addedValue', 'offGoal']): string {
  return [
    '# Rules',
    '## Signals',
    ...signals.map((name) => `- \`${name}\` — something`),
    '## Table',
    '| Verdict | When | Reason |',
    '|---|---|---|',
    ...rows,
  ].join('\n')
}

function errorOf(markdown: string) {
  const result = parseRules(markdown)
  if (result.ok) throw new Error('expected the rules to be refused')
  return result.error
}

describe('parseRules (D-11, D-15)', () => {
  it('reads the default rules into five rules, the last one "always"', () => {
    const result = parseRules(DEFAULT_RULES_MD)

    if (!result.ok) throw new Error(result.error.message)
    expect(result.rules.map((rule) => rule.verdict)).toEqual(['Not enough evidence', 'Go to the source', 'Skim', 'Watch', 'Skip'])
    expect(result.rules.map((rule) => rule.always)).toEqual([false, false, false, false, true])
  })

  it('requires a last row of "always"', () => {
    const error = errorOf(file(['| Watch | addedValue = high | Good. |']))

    expect(error.row).toBe(1)
    expect(error.message).toContain('"always"')
  })

  it('refuses a row after "always", naming that row', () => {
    const error = errorOf(file(['| Skip | always | A. |', '| Watch | addedValue = high | B. |']))

    expect(error.row).toBe(1)
    expect(error.message).toContain('last row')
  })

  it('names the row and the expected verdicts for an unknown verdict', () => {
    const error = errorOf(file(['| Maybe | addedValue = high | x |', '| Skip | always | x |']))

    expect(error.row).toBe(1)
    expect(error.message).toBe('unknown verdict "Maybe" (expected one of: Not enough evidence, Go to the source, Skim, Watch, Skip)')
  })

  it('names the row and the expected values for a value outside the enum', () => {
    const error = errorOf(file(['| Skip | always | x |'.replace('Skip', 'Watch').replace('always', 'reviewed = video'), '| Skip | always | x |']))

    expect(error.row).toBe(1)
    expect(error.message).toBe('"video" is not a value of "reviewed" (expected: metadata, transcript, footage)')
  })

  it.each(['__proto__', 'constructor', 'prototype', 'nonsense'])('refuses the field "%s" in a condition (M-6)', (field) => {
    const error = errorOf(file([`| Watch | ${field} = x | x |`, '| Skip | always | x |']))

    expect(error.row).toBe(1)
    expect(error.message).toContain(`unknown field "${field}"`)
  })

  it('refuses a field that the Signals section does not list', () => {
    const error = errorOf(file(['| Watch | addedValue = high | x |', '| Skip | always | x |'], ['goal', 'reviewed']))

    expect(error.message).toContain('not listed in the Signals section')
  })

  it('refuses a Signals section that names a field outside the fixed list', () => {
    const error = errorOf(file(['| Skip | always | x |'], ['goal', '__proto__']))

    expect(error.row).toBe(0)
    expect(error.message).toContain('unknown field "__proto__"')
  })

  it.each(['{__proto__}', '{constructor.name}', '{reference.__proto__}', '{claims.0.text}'])('refuses the placeholder %s (M-6)', (placeholder) => {
    const error = errorOf(file([`| Skip | always | See ${placeholder}. |`]))

    expect(error.row).toBe(1)
    expect(error.message).toContain('unknown placeholder')
  })

  it('refuses a missing Signals section and a missing table', () => {
    expect(errorOf('| Verdict | When | Reason |\n|---|---|---|\n| Skip | always | x |').message).toContain('Signals')
    expect(errorOf('## Signals\n- `goal`').message).toContain('decision table')
  })

  it('reads AND-joined conditions with every operator', () => {
    const result = parseRules(
      file(['| Watch | addedValue >= high AND offGoal != true AND reviewed = footage AND segment has end | x |', '| Skip | always | x |']),
    )

    if (!result.ok) throw new Error(result.error.message)
    expect(result.rules[0]?.conditions.map((c) => `${c.signal} ${c.operator} ${c.value}`)).toEqual([
      'addedValue >= high',
      'offGoal != true',
      'reviewed = footage',
      'segment has end',
    ])
  })

  it('applies >= and <= to the ordered added value, and != to an unset one', () => {
    const rules = parseRules(
      file([
        '| Watch | addedValue >= high | high |',
        '| Skim | addedValue <= low | low |',
        '| Skip | always | other |',
      ]),
    )
    if (!rules.ok) throw new Error(rules.error.message)

    const verdictFor = (addedValue: RuleFindings['addedValue']) => classify(rules.rules, { ...BASE, addedValue }).verdict
    expect(verdictFor('high')).toBe('Watch')
    expect(verdictFor('low')).toBe('Skim')
    expect(verdictFor(undefined)).toBe('Skip')
  })
})
