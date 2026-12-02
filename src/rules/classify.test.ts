import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classify, parseRules, type Rule, type RuleFindings } from './index'

// The default rules the app serves (technical design, "Rules file contract").
const DEFAULT_RULES_MD = readFileSync('public/rules/viewing-rules.md', 'utf8')

function defaultRules(): Rule[] {
  const parsed = parseRules(DEFAULT_RULES_MD)
  if (!parsed.ok) throw new Error(`default rules do not parse: ${parsed.error.message}`)
  return parsed.rules
}

const BASE: RuleFindings = { goal: 'build Commonplace', reviewed: 'transcript', offGoal: false, claims: [] }
const text = (value: string) => [{ kind: 'text' as const, text: value }]

// TC-029: one findings fixture per verdict, read through the default rules.
describe('TC-029 classify with the default rules', () => {
  it('says Not enough evidence when only metadata was reviewed, and names the goal', () => {
    const result = classify(defaultRules(), { ...BASE, reviewed: 'metadata' })

    expect(result.verdict).toBe('Not enough evidence')
    expect(result.reason).toEqual(text('Only metadata was reviewed for "build Commonplace".'))
  })

  it('says Go to the source when a reference exists and the video adds little, with the URL as a link segment', () => {
    const findings: RuleFindings = {
      ...BASE,
      reference: { url: 'https://example.com/guide', supports: 'the whole claim' },
      addedValue: 'low',
    }

    const result = classify(defaultRules(), findings)

    expect(result.verdict).toBe('Go to the source')
    expect(result.reason).toEqual([
      { kind: 'url', url: 'https://example.com/guide' },
      { kind: 'text', text: ' answers this; the video adds little.' },
    ])
  })

  it('says Skim with the segment when a segment is given and the video is off goal', () => {
    const findings: RuleFindings = { ...BASE, goal: 'learn agent loops', segment: { start: '10:38', end: '16:40' }, offGoal: true }

    const result = classify(defaultRules(), findings)

    expect(result.verdict).toBe('Skim')
    expect(result.segment).toEqual({ start: '10:38', end: '16:40' })
    expect(result.reason).toEqual(text('Watch 10:38–16:40 for "learn agent loops".'))
  })

  it('says Watch when the added value is high', () => {
    const result = classify(defaultRules(), { ...BASE, addedValue: 'high' })

    expect(result.verdict).toBe('Watch')
    expect(result.reason).toEqual(text('Useful throughout for "build Commonplace".'))
  })

  it('says Skip when no earlier row matches', () => {
    const result = classify(defaultRules(), BASE)

    expect(result.verdict).toBe('Skip')
    expect(result.reason).toEqual(text('Little here for "build Commonplace".'))
  })

  it('lets the first matching row win when two match', () => {
    // Rows 1 (metadata) and 4 (high added value) both match.
    const result = classify(defaultRules(), { ...BASE, reviewed: 'metadata', addedValue: 'high' })

    expect(result.verdict).toBe('Not enough evidence')
  })

  it('names what was reviewed alongside the goal (R-012)', () => {
    const result = classify(defaultRules(), { ...BASE, goal: 'learn agent loops', reviewed: 'footage' })

    expect(result.goal).toBe('learn agent loops')
    expect(result.reviewed).toBe('footage')
  })
})

// TC-030: claim support is the reviewer's own list, apart from the verdict (R-013, D-20).
describe('TC-030 claims are listed separately and never change the verdict', () => {
  const usefulSegment: RuleFindings = {
    ...BASE,
    segment: { start: '10:38', end: '16:40' },
    offGoal: true,
    claims: [{ text: '10x faster', timestamp: '12:01', status: 'unverified' }],
  }

  it('returns each claim with its text, timestamp and status', () => {
    const result = classify(defaultRules(), usefulSegment)

    expect(result.claims).toEqual([{ text: '10x faster', timestamp: '12:01', status: 'unverified' }])
  })

  it.each(['supported', 'contradicted', 'unverified'] as const)('gives the same verdict and reason when the claim is %s', (status) => {
    const withoutClaims = classify(defaultRules(), { ...usefulSegment, claims: [] })

    const result = classify(defaultRules(), { ...usefulSegment, claims: [{ text: '10x faster', timestamp: '12:01', status }] })

    expect(result.verdict).toBe(withoutClaims.verdict)
    expect(result.reason).toEqual(withoutClaims.reason)
    expect(result.claims[0]?.status).toBe(status)
  })

  it('keeps the reviewer\'s status even when a rules file talks about claim statuses', () => {
    const parsed = parseRules(DEFAULT_RULES_MD.replace('Little here for', 'contradicted supported unverified, little here for'))
    if (!parsed.ok) throw new Error(parsed.error.message)

    const result = classify(parsed.rules, { ...BASE, claims: [{ text: 'a', timestamp: '00:01', status: 'supported' }] })

    expect(result.claims[0]?.status).toBe('supported')
  })
})
