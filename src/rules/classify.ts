import type { Classification, Condition, Placeholder, ReasonPart, Rule, RuleFindings, Segment } from './types'

// Applies the rules to the reviewer's findings: the first row whose conditions all hold decides
// the verdict and the reason. Claim statuses are the reviewer's and are passed through untouched
// (D-20); no rule can set or change one. `parseRules` guarantees a last `always` row.
export function classify(rules: readonly Rule[], findings: RuleFindings): Classification {
  const rule = rules.find((candidate) => candidate.always || candidate.conditions.every((c) => holds(c, findings)))
  if (!rule) throw new Error('rules have no "always" row') // parseRules never returns such rules
  const usesSegment = rule.conditions.some((condition) => condition.signal === 'segment')
  return {
    verdict: rule.verdict,
    reason: reasonSegments(rule.reason, findings),
    ...(usesSegment && findings.segment ? { segment: findings.segment } : {}),
    goal: findings.goal,
    reviewed: findings.reviewed,
    claims: findings.claims.map((claim) => ({ ...claim })),
  }
}

function holds(condition: Condition, findings: RuleFindings): boolean {
  const { signal, operator, value } = condition
  if (operator === 'has') return Boolean(partOf(findings, signal, value))
  const actual = signalValue(findings, signal)
  switch (operator) {
    case '=':
      return actual === value
    case '!=':
      return actual !== value
    case '>=':
      return actual !== undefined && rank(actual) >= rank(value)
    case '<=':
      return actual !== undefined && rank(actual) <= rank(value)
  }
}

// `addedValue` is the only ordered signal: low is below high.
function rank(value: string): number {
  return value === 'high' ? 1 : 0
}

function signalValue(findings: RuleFindings, signal: Condition['signal']): string | undefined {
  switch (signal) {
    case 'reviewed':
      return findings.reviewed
    case 'addedValue':
      return findings.addedValue
    case 'offGoal':
      return String(findings.offGoal)
    case 'goal':
    case 'segment':
    case 'reference':
      return undefined // not compared; `parseRules` refuses such conditions
  }
}

// What a rule can read from the findings once the optional parts are filled with blanks.
type Resolved = {
  goal: string
  reviewed: string
  addedValue: string
  segment: { start: string; end: string }
  reference: { url: string; supports: string }
}

function resolve(findings: RuleFindings): Resolved {
  return {
    goal: findings.goal,
    reviewed: findings.reviewed,
    addedValue: findings.addedValue ?? '',
    segment: findings.segment ?? { start: '', end: '' },
    reference: findings.reference ?? { url: '', supports: '' },
  }
}

// `field has part`: true when that part was filled in. A switch on fixed names, never a path walk (M-6).
function partOf(findings: RuleFindings, signal: Condition['signal'], part: string): string {
  const resolved = resolve(findings)
  switch (`${signal}.${part}`) {
    case 'segment.start':
      return resolved.segment.start
    case 'segment.end':
      return resolved.segment.end
    case 'reference.url':
      return resolved.reference.url
    case 'reference.supports':
      return resolved.reference.supports
    default:
      return ''
  }
}

// Placeholders are filled by this switch on a fixed list of names, never by looking a path up in
// the findings (M-6). A URL is its own segment so `ui` can check it before making a link (M-7).
function reasonSegments(parts: readonly ReasonPart[], findings: RuleFindings): Segment[] {
  const resolved = resolve(findings)
  const segments: Segment[] = []
  for (const part of parts) {
    if (part.kind === 'placeholder' && part.name === 'reference.url') {
      segments.push({ kind: 'url', url: resolved.reference.url })
      continue
    }
    const text = part.kind === 'text' ? part.text : valueOf(part.name, resolved)
    const last = segments[segments.length - 1]
    if (last?.kind === 'text') last.text += text
    else segments.push({ kind: 'text', text })
  }
  return segments
}

function valueOf(name: Placeholder, resolved: Resolved): string {
  switch (name) {
    case 'goal':
      return resolved.goal
    case 'reviewed':
      return resolved.reviewed
    case 'addedValue':
      return resolved.addedValue
    case 'segment.start':
      return resolved.segment.start
    case 'segment.end':
      return resolved.segment.end
    case 'reference.url':
      return resolved.reference.url
    case 'reference.supports':
      return resolved.reference.supports
  }
}
