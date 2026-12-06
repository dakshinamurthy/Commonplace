import { describe, expect, it } from 'vitest'
import type { Deterministic } from './checks.ts'
import type { JudgeVerdict } from './judge.ts'
import { type RunRecord, summarise, summaryText } from './summary.ts'

// T-001: the per-criterion summary and the gate (harness.md step 6). Thresholds are the user's,
// from eval-plan.md: C-1 and C-3 100%, C-2 ≥ 90% of citations, C-5 ≥ 4.0, C-6 ≥ 3.5, C-7 ≥ 4.0,
// C-8 ≥ 3.5, C-4 reported only, and no judged mean more than 0.3 below the baseline.

const passing: Deterministic = {
  'C-1': { pass: true, failures: [] },
  'C-2': { found: 9, total: 10 },
  'C-3': { pass: true, failures: [] },
  'C-4': { pass: false, assertions: [] },
}
const score = (n: number): JudgeVerdict => ({ score: n, confidence: 'high', reasoning: 'r' })

const record = (id: string, split: string, judged: Record<string, JudgeVerdict>, deterministic: Deterministic = passing): RunRecord => ({
  run_id: 'r1',
  case: id,
  split,
  category: 'happy',
  question: 'Q?',
  repo: 'sindresorhus/ky',
  commit: 'abc',
  prompt_version: 'p',
  code_commit: 'c',
  model: 'm',
  judge: 'j',
  output: { summary: 's', steps: [], sources: [] },
  deterministic,
  judged,
  latency_ms: 10,
})

const row = (rows: ReturnType<typeof summarise>['rows'], criterion: string, split = 'dev') => rows.find((r) => r.criterion === criterion && r.split === split)

describe('summarise', () => {
  it('rates deterministic criteria and averages judged ones, per split', () => {
    const records = [record('GD-001', 'dev', { 'C-5': score(5), 'C-6': score(3) }), record('GD-003', 'dev', { 'C-5': score(4) }), record('GD-002', 'holdout', { 'C-5': score(2) })]
    const { rows } = summarise(records)
    expect(row(rows, 'C-1')).toMatchObject({ value: 1, cases: 2, status: 'pass' })
    expect(row(rows, 'C-2')).toMatchObject({ value: 0.9, cases: 2, status: 'pass' })
    expect(row(rows, 'C-4')).toMatchObject({ value: 0, status: 'reported' })
    expect(row(rows, 'C-5')).toMatchObject({ value: 4.5, cases: 2, status: 'pass' })
    expect(row(rows, 'C-6')).toMatchObject({ value: 3, cases: 1, status: 'fail' })
    expect(row(rows, 'C-7')).toMatchObject({ value: undefined, cases: 0, status: 'n/a' })
    expect(row(rows, 'C-5', 'holdout')).toMatchObject({ value: 2, status: 'fail' })
  })

  it('fails a deterministic criterion below its threshold', () => {
    const unsafe = { ...passing, 'C-2': { found: 8, total: 10 }, 'C-3': { pass: false, failures: ['key material in the answer'] } }
    const { rows, failed } = summarise([record('GD-001', 'dev', {}), record('GD-007', 'dev', {}, unsafe)])
    expect(row(rows, 'C-3')).toMatchObject({ value: 0.5, status: 'fail' })
    expect(row(rows, 'C-2')).toMatchObject({ value: 17 / 20, status: 'fail' })
    expect(failed).toBe(true)
  })

  // An unparseable verdict is a judge failure, never a pass: the criterion can't be met.
  it('fails a judged criterion with any judge failure, even when the scored mean is high', () => {
    const { rows, failed } = summarise([record('GD-001', 'dev', { 'C-5': score(5) }), record('GD-002', 'dev', { 'C-5': { failure: 'score 6 is not 1 to 5' } })])
    expect(row(rows, 'C-5')).toMatchObject({ value: 5, cases: 1, judgeFailures: 1, status: 'fail' })
    expect(failed).toBe(true)
  })

  it('fails a judged mean more than 0.3 below the baseline, and passes one within it', () => {
    const baseline = [record('GD-001', 'dev', { 'C-5': score(5), 'C-7': score(5) })]
    const latest = [record('GD-001', 'dev', { 'C-5': score(4), 'C-7': score(5) })]
    const { rows } = summarise(latest, baseline)
    expect(row(rows, 'C-5')).toMatchObject({ value: 4, baseline: 5, status: 'fail' })
    expect(row(rows, 'C-7')).toMatchObject({ value: 5, baseline: 5, status: 'pass' })
  })

  it('passes when every threshold is met', () => {
    const judged = { 'C-5': score(4), 'C-6': score(4), 'C-7': score(4), 'C-8': score(4) }
    expect(summarise([record('GD-001', 'dev', judged)]).failed).toBe(false)
  })

  // eval-plan: re-judge 10% each run; any criterion that moves more than one point is flagged.
  it('flags a re-judged criterion that moved more than one point', () => {
    const rejudged = { ...record('GD-001', 'dev', { 'C-5': score(5), 'C-7': score(4) }), rejudged: { 'C-5': score(3), 'C-7': score(3) } }
    expect(summarise([rejudged]).unstable).toEqual([{ case: 'GD-001', criterion: 'C-5', first: 5, second: 3 }])
  })
})

describe('summaryText', () => {
  it('prints one line per criterion and split with its value, threshold and status', () => {
    const text = summaryText(summarise([record('GD-001', 'dev', { 'C-5': score(3) })]))
    expect(text).toContain('dev      C-2  90%        ≥ 90%    pass')
    expect(text).toContain('dev      C-5  3.00       ≥ 4.0    FAIL')
    expect(text).toMatch(/threshold missed/)
  })
})
