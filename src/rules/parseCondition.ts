import { listOf, SIGNALS } from './signals'
import type { Condition, Operator } from './types'

// A small result type so a bad cell becomes a message for the row, not an exception.
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string }

const HAS = /^([A-Za-z_]\w*)\s+has\s+(\S+)$/
const COMPARE = /^([A-Za-z_]\w*)\s*(!=|>=|<=|=)\s*(\S.*)$/

// One condition of a `When` cell: `field = value`, `field != value`, `field >= value`,
// `field <= value` or `field has part`. `enabled` are the signals the file's Signals section lists.
export function parseCondition(source: string, enabled: ReadonlySet<string>): Parsed<Condition> {
  const parts = splitCondition(source)
  if (!parts) {
    return fail(`condition "${source}" is not "field = value", "field != value", "field >= value", "field <= value" or "field has part"`)
  }
  const { field, operator, value } = parts
  const spec = SIGNALS.get(field)
  if (!spec) return fail(`unknown field "${field}" (expected one of: ${listOf(SIGNALS.keys())})`)
  if (!enabled.has(field)) return fail(`field "${field}" is not listed in the Signals section`)
  const problem = problemWith(spec, field, operator, value)
  if (problem) return fail(problem)
  return { ok: true, value: { signal: spec.name, operator, value } }
}

function splitCondition(source: string): { field: string; operator: Operator; value: string } | undefined {
  const has = HAS.exec(source)
  if (has?.[1] && has[2]) return { field: has[1], operator: 'has', value: has[2] }
  const compare = COMPARE.exec(source)
  if (compare?.[1] && compare[2] && compare[3]) return { field: compare[1], operator: compare[2] as Operator, value: compare[3] }
  return undefined
}

function problemWith(spec: NonNullable<ReturnType<typeof SIGNALS.get>>, field: string, operator: Operator, value: string): string | undefined {
  switch (spec.kind) {
    case 'text':
      return `"${field}" can be used in a reason but not in a condition`
    case 'group':
      if (operator !== 'has') return `"${field}" is used as "${field} has <part>" (expected part: ${listOf(spec.parts)})`
      return spec.parts.includes(value) ? undefined : `"${field} has ${value}" is not a part (expected: ${listOf(spec.parts)})`
    case 'flag':
      return checked(field, operator, value, { operators: ['=', '!='], values: ['true', 'false'] })
    case 'enum':
      return checked(field, operator, value, { operators: spec.ordered ? ['=', '!=', '>=', '<='] : ['=', '!='], values: spec.values })
  }
}

type Allowed = { operators: readonly string[]; values: readonly string[] }

function checked(field: string, operator: Operator, value: string, allowed: Allowed): string | undefined {
  if (!allowed.operators.includes(operator)) return `"${field}" accepts ${allowed.operators.join(' ')} (not ${operator})`
  return allowed.values.includes(value) ? undefined : `"${value}" is not a value of "${field}" (expected: ${listOf(allowed.values)})`
}

function fail(message: string): Parsed<never> {
  return { ok: false, message }
}
