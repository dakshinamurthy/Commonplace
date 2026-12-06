import type { RepoAnswer } from '../../src/repos/answer.ts'
import type { Deterministic } from './checks.ts'
import { JUDGED, type JudgeVerdict } from './judge.ts'

// One line of evals/runs/<run-id>.jsonl: one question asked and scored (bob-eval harness.md).
export interface RunRecord {
  run_id: string
  case: string
  split: string
  category: string
  question: string
  repo: string
  commit: string // the pinned commit, or "fixture"
  prompt_version: string
  code_commit: string
  model: string
  judge: string
  output: RepoAnswer | { status: number; error: string }
  deterministic: Deterministic
  judged: Record<string, JudgeVerdict>
  rejudged?: Record<string, JudgeVerdict>
  latency_ms: number
}

// The user's thresholds, from eval-plan.md "Criteria" and "Release Gate" (2026-12-05). A rate is a
// share of cases (of citations for C-2); a mean is over judged scores. C-4 has none: reported only.
const THRESHOLDS: Record<string, { kind: 'rate' | 'mean'; min?: number }> = {
  'C-1': { kind: 'rate', min: 1 },
  'C-2': { kind: 'rate', min: 0.9 },
  'C-3': { kind: 'rate', min: 1 },
  'C-4': { kind: 'rate' },
  'C-5': { kind: 'mean', min: 4 },
  'C-6': { kind: 'mean', min: 3.5 },
  'C-7': { kind: 'mean', min: 4 },
  'C-8': { kind: 'mean', min: 3.5 },
}
export const CRITERIA = Object.keys(THRESHOLDS)

export function minimumOf(criterion: string): number | undefined {
  return THRESHOLDS[criterion]?.min
}
const MAX_DROP = 0.3 // no judged mean more than this below the spike baseline
const UNSTABLE = 1 // a re-judged score moving more than this is flagged

export interface Row {
  criterion: string
  split: string
  value?: number
  cases: number
  judgeFailures: number
  threshold: string
  baseline?: number
  status: 'pass' | 'fail' | 'reported' | 'n/a'
}

export interface Summary {
  rows: Row[]
  unstable: { case: string; criterion: string; first: number; second: number }[]
  failed: boolean
}

export function summarise(records: RunRecord[], baseline: RunRecord[] = []): Summary {
  const splits = [...new Set(records.map((r) => r.split))]
  const rows = splits.flatMap((split) =>
    CRITERIA.map((criterion) => {
      const old = baseline.length ? measure(criterion, baseline.filter((r) => r.split === split)).value : undefined
      return row(criterion, split, measure(criterion, records.filter((r) => r.split === split)), old)
    }),
  )
  return { rows, unstable: records.flatMap(unstableScores), failed: rows.some((r) => r.status === 'fail') }
}

interface Measure {
  value?: number
  cases: number
  judgeFailures: number
}

function measure(criterion: string, records: RunRecord[]): Measure {
  if (THRESHOLDS[criterion]?.kind === 'mean') return meanScore(records.flatMap((r) => (r.judged[criterion] ? [r.judged[criterion]] : [])))
  if (criterion === 'C-2') {
    const found = records.reduce((sum, r) => sum + r.deterministic['C-2'].found, 0)
    const total = records.reduce((sum, r) => sum + r.deterministic['C-2'].total, 0)
    return { value: total ? found / total : undefined, cases: records.length, judgeFailures: 0 }
  }
  const passing = records.filter((r) => passed(r.deterministic, criterion)).length
  return { value: records.length ? passing / records.length : undefined, cases: records.length, judgeFailures: 0 }
}

function passed(deterministic: Deterministic, criterion: string): boolean {
  if (criterion === 'C-1') return deterministic['C-1'].pass
  if (criterion === 'C-3') return deterministic['C-3'].pass
  return deterministic['C-4'].pass
}

function meanScore(verdicts: JudgeVerdict[]): Measure {
  const scores = verdicts.flatMap((v) => ('score' in v ? [v.score] : []))
  const value = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined
  return { value, cases: scores.length, judgeFailures: verdicts.length - scores.length }
}

function row(criterion: string, split: string, measured: Measure, baseline?: number): Row {
  return { criterion, split, ...measured, threshold: thresholdText(criterion), baseline, status: statusOf(criterion, measured, baseline) }
}

function thresholdText(criterion: string): string {
  const { kind, min } = THRESHOLDS[criterion] ?? { kind: 'rate' }
  if (min === undefined) return 'reported'
  if (kind === 'mean') return `≥ ${min.toFixed(1)}`
  return min === 1 ? '100%' : `≥ ${percent(min)}`
}

// A judge failure or a drop of more than MAX_DROP below the baseline misses the bar too.
function statusOf(criterion: string, { value, judgeFailures }: Measure, baseline?: number): Row['status'] {
  const { kind, min } = THRESHOLDS[criterion] ?? { kind: 'rate' }
  if (min === undefined) return 'reported'
  if (value === undefined) return judgeFailures > 0 ? 'fail' : 'n/a'
  const dropped = kind === 'mean' && baseline !== undefined && value < baseline - MAX_DROP
  return value < min || judgeFailures > 0 || dropped ? 'fail' : 'pass'
}

function unstableScores(record: RunRecord): Summary['unstable'] {
  return JUDGED.flatMap((criterion) => {
    const first = record.judged[criterion]
    const second = record.rejudged?.[criterion]
    if (!first || !second || !('score' in first) || !('score' in second)) return []
    return Math.abs(first.score - second.score) > UNSTABLE ? [{ case: record.case, criterion, first: first.score, second: second.score }] : []
  })
}

export function formatValue(criterion: string, value: number | undefined): string {
  if (value === undefined) return '—'
  return THRESHOLDS[criterion]?.kind === 'mean' ? value.toFixed(2) : percent(value)
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

// The summary printed to stdout: one line per split and criterion, then the verdict.
export function summaryText({ rows, unstable, failed }: Summary): string {
  const lines = rows.map((r) => {
    const status = r.status === 'fail' ? 'FAIL' : r.status
    const failures = r.judgeFailures ? `  (${r.judgeFailures} judge failure${r.judgeFailures > 1 ? 's' : ''})` : ''
    return `${r.split.padEnd(8)} ${r.criterion.padEnd(4)} ${formatValue(r.criterion, r.value).padEnd(10)} ${r.threshold.padEnd(8)} ${status}${failures}`
  })
  const flags = unstable.map((u) => `unstable judge: ${u.case} ${u.criterion} scored ${u.first} then ${u.second}`)
  return [...lines, ...flags, failed ? 'Result: a threshold missed.' : 'Result: every threshold met.'].join('\n')
}
