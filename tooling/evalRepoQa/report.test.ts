import { describe, expect, it } from 'vitest'
import { reportMarkdown } from './report.ts'
import { type RunRecord, summarise } from './summary.ts'

// T-001: evals/eval-report.md, filled from bob-eval's template after every run.
const record = (id: string, split: string, c5: number, c1 = true): RunRecord => ({
  run_id: 'run-2',
  case: id,
  split,
  category: split === 'dev' ? 'happy' : 'edge',
  question: 'Q?',
  repo: 'sindresorhus/ky',
  commit: 'abc',
  prompt_version: 'server/repos/ask.ts@sha256:111',
  code_commit: 'c0ffee',
  model: 'claude-opus-5-5',
  judge: 'claude-sonnet-5-5@judge-prompt-v1',
  output: { summary: 's', steps: [], sources: [] },
  deterministic: { 'C-1': { pass: c1, failures: c1 ? [] : ['no sources'] }, 'C-2': { found: 1, total: 1 }, 'C-3': { pass: true, failures: [] }, 'C-4': { pass: true, assertions: [] } },
  judged: { 'C-5': { score: c5, confidence: 'high', reasoning: 'Wrong default statuses.' } },
  latency_ms: 1000,
})

describe('reportMarkdown', () => {
  const records = [record('GD-001', 'dev', 3, false), record('GD-002', 'holdout', 5)]
  const baseline = [record('GD-001', 'dev', 4), record('GD-002', 'holdout', 5)]
  const markdown = reportMarkdown({
    runId: 'run-2',
    records,
    summary: summarise(records, baseline),
    baseline: { runId: 'run-1', summary: summarise(baseline) },
    pins: { 'sindresorhus/ky': 'abc' },
  })

  it('records the run: id, prompt version, models and pinned commits', () => {
    expect(markdown).toContain('| Run ID | run-2 |')
    expect(markdown).toContain('| Prompt version | server/repos/ask.ts@sha256:111 |')
    expect(markdown).toContain('| Generation model | claude-opus-5-5 |')
    expect(markdown).toContain('| Judge | claude-sonnet-5-5@judge-prompt-v1 |')
    expect(markdown).toContain('sindresorhus/ky@abc')
  })

  it('scores each criterion per split against its threshold and the baseline', () => {
    expect(markdown).toContain('| C-5 | dev | ≥ 4.0 | 4.00 | — | 3.00 | fail |')
    expect(markdown).toContain('| C-1 | holdout | 100% | 100% | — | 100% | pass |')
    expect(markdown).toMatch(/Verdict against the release gate: Not yet/)
  })

  it('lists each failure with what went wrong', () => {
    expect(markdown).toContain('| GD-001 | C-1 | no sources |')
    expect(markdown).toContain('| GD-001 | C-5 | 3/5: Wrong default statuses. |')
    expect(markdown).not.toMatch(/\| GD-002 \| C-5/)
  })
})
