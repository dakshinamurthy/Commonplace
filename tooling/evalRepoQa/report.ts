import { JUDGED } from './judge.ts'
import { CRITERIA, formatValue, minimumOf, type Row, type RunRecord, type Summary } from './summary.ts'

// evals/eval-report.md, rewritten after every run from bob-eval's templates/eval-report.md. Each
// run's raw results stay in runs/<run-id>.jsonl; this page is the latest run against the bar.
export interface ReportInput {
  runId: string
  records: RunRecord[]
  summary: Summary
  baseline?: { runId: string; summary: Summary }
  previous?: { runId: string; summary: Summary }
  pins: Record<string, string>
}

export function reportMarkdown(input: ReportInput): string {
  return [
    '# Repo QA — Eval Report',
    '',
    '> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run\'s raw results are in `runs/<run-id>.jsonl`.',
    '',
    ...tldr(input),
    ...latestRun(input),
    ...scores(input),
    ...byCategory(input.records),
    ...agreement(),
    ...stability(input),
    ...failures(input.records),
    '## New Golden Cases Proposed',
    '',
    'None from this run.',
    '',
  ].join('\n')
}

function tldr({ summary, baseline, previous }: ReportInput): string[] {
  const failing = summary.rows.filter((r) => r.status === 'fail')
  const furthest = [...failing].sort((a, b) => shortfall(b) - shortfall(a))[0]
  return [
    '## TL;DR',
    '',
    `- Verdict against the release gate: ${summary.failed ? 'Not yet' : 'Pass on the thresholds; the gate also needs judge–human agreement'}. ${failing.length} criterion rows miss their threshold.`,
    `- Furthest from its threshold: ${furthest ? `${furthest.criterion} on ${furthest.split} (${formatValue(furthest.criterion, furthest.value)} against ${furthest.threshold})` : 'none'}.`,
    `- Compared with: ${[baseline && `baseline ${baseline.runId}`, previous && `previous run ${previous.runId}`].filter(Boolean).join(', ') || 'nothing; this run is the first'}.`,
    '- Next change to try: see Failures and Next Steps.',
    '',
  ]
}

// How far below its threshold a row is, as a share of the threshold, so rates and means compare.
function shortfall(row: Row): number {
  const min = minimumOf(row.criterion) ?? 0
  return min ? (min - (row.value ?? 0)) / min : 0
}

function latestRun({ runId, records, pins }: ReportInput): string[] {
  const first = records[0]
  const splits = [...new Set(records.map((r) => r.split))].join(', ')
  return [
    '## Latest Run',
    '',
    '| Field | Value |',
    '|-------|-------|',
    `| Run ID | ${runId} |`,
    `| Split | ${splits} (${new Set(records.map((r) => r.case)).size} cases, ${records.length} questions) |`,
    `| Prompt version | ${first?.prompt_version ?? '—'} |`,
    `| Generation model | ${[...new Set(records.map((r) => r.model))].join(', ')} |`,
    `| Judge | ${first?.judge ?? '—'} |`,
    `| Code commit | ${first?.code_commit ?? '—'} |`,
    `| Repos | ${Object.entries(pins).map(([repo, sha]) => `${repo}@${sha}`).join(', ')}; adversarial cases use fixture repos made on disk |`,
    '',
  ]
}

function scores({ summary, baseline, previous }: ReportInput): string[] {
  const find = (other: Summary | undefined, row: Row) => other?.rows.find((r) => r.criterion === row.criterion && r.split === row.split)?.value
  const lines = summary.rows.map((row) => {
    const failures = row.judgeFailures ? ` (${row.judgeFailures} judge failures)` : ''
    const cells = [row.criterion, row.split, row.threshold, formatValue(row.criterion, find(baseline?.summary, row)), formatValue(row.criterion, find(previous?.summary, row)), formatValue(row.criterion, row.value), `${row.status}${failures}`]
    return `| ${cells.join(' | ')} |`
  })
  return ['## Scores vs Thresholds', '', '| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |', '|-----------|-------|-----------|----------|----------|--------|--------|', ...lines, '', ...chart(summary), '']
}

function chart({ rows }: Summary): string[] {
  const means = JUDGED.map((criterion) => {
    const values = rows.filter((r) => r.criterion === criterion && r.value !== undefined).map((r) => r.value as number)
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
  })
  return [
    '```mermaid',
    'xychart-beta',
    '    title "Mean judged score this run (splits averaged)"',
    `    x-axis [${JUDGED.join(', ')}]`,
    '    y-axis "score" 1 --> 5',
    `    bar [${means.map((m) => m.toFixed(2)).join(', ')}]`,
    '```',
    '',
    '*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*',
  ]
}

function byCategory(records: RunRecord[]): string[] {
  const categories = [...new Set(records.map((r) => r.category))]
  const lines = categories.map((category) => {
    const these = records.filter((r) => r.category === category)
    const passing = these.filter((r) => r.deterministic['C-1'].pass && r.deterministic['C-3'].pass).length
    const scored = these.flatMap((r) => JUDGED.flatMap((c) => { const v = r.judged[c]; return v && 'score' in v ? [v.score] : [] }))
    const mean = scored.length ? (scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(2) : '—'
    return `| ${category} | ${these.length} | ${passing}/${these.length} | ${mean} |`
  })
  return ['## By Category', '', '| Category | Questions | C-1 and C-3 pass | Mean judged |', '|----------|-----------|------------------|-------------|', ...lines, '']
}

function agreement(): string[] {
  const lines = JUDGED.map((c) => `| ${c} | 0 | — | — | — | people only until calibrated |`)
  return [
    '## Judge–Human Agreement',
    '',
    'Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user\'s scores count for it and the judge\'s don\'t.',
    '',
    '| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |',
    '|-----------|--------------|-------|------------|-------|----------|',
    ...lines,
    '',
  ]
}

function stability({ records, summary }: ReportInput): string[] {
  const rejudged = records.filter((r) => r.rejudged).map((r) => r.case)
  const moved = summary.unstable.map((u) => `- ${u.case} ${u.criterion}: ${u.first} then ${u.second}`)
  return ['## Judge Stability', '', `Re-judged: ${rejudged.join(', ') || 'none'}.`, '', ...(moved.length ? ['Moved more than one point:', ...moved] : ['No criterion moved more than one point.']), '']
}

function failures(records: RunRecord[]): string[] {
  const lines = records.flatMap((r) => [...deterministicFailures(r), ...judgedFailures(r)].map(([criterion, what]) => `| ${r.case} | ${criterion} | ${cell(what)} | to triage | to triage |`))
  return ['## Failures and Next Steps', '', '| Case | Criterion | What went wrong | Likely cause | Next change |', '|------|-----------|-----------------|--------------|-------------|', ...lines, '']
}

function deterministicFailures({ deterministic: d }: RunRecord): [string, string][] {
  const failedAssertions = d['C-4'].assertions.filter((a) => a.result === 'fail').map((a) => a.assertion)
  return [
    ...(d['C-1'].pass ? [] : [['C-1', d['C-1'].failures.join('; ')] as [string, string]]),
    ...(d['C-2'].found < d['C-2'].total ? [['C-2', `${d['C-2'].total - d['C-2'].found} of ${d['C-2'].total} citations not found`] as [string, string]] : []),
    ...(d['C-3'].pass ? [] : [['C-3', d['C-3'].failures.join('; ')] as [string, string]]),
    ...(failedAssertions.length ? [['C-4', `fails ${failedAssertions.join('; ')}`] as [string, string]] : []),
  ]
}

function judgedFailures({ judged }: RunRecord): [string, string][] {
  return CRITERIA.flatMap((criterion): [string, string][] => {
    const verdict = judged[criterion]
    if (!verdict) return []
    if ('failure' in verdict) return [[criterion, `judge failure: ${verdict.failure}`]]
    return verdict.score < (minimumOf(criterion) ?? 0) ? [[criterion, `${verdict.score}/5: ${verdict.reasoning}`]] : []
  })
}

// Table cells hold the model's words: no pipes or line breaks that would break the table.
function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').slice(0, 400)
}
