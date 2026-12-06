import type { ClassifyAnswer, Classified } from '../../server/store/classifyAnswer.ts'
import { type Check, type Label, type Score, scoreAnswer, structuralChecks, type Summary, summarise } from './checks.ts'

// One case of .sdlc/image-sorting/golden-data.json, as far as the harness reads it.
export interface ClassifyCase {
  id: string
  title: string
  category: string
  expected_label: Label | null
  inputs: Record<string, unknown>
}

export interface CaseResult {
  id: string
  title: string
  label: Label | null
  status: 'ran' | 'skipped'
  classification?: Classified
  score?: Score
  reason?: string // why it was skipped, or why the run gave no answer
  answer?: ClassifyAnswer
  checks?: Check[]
}

export interface ClassifyRun {
  results: CaseResult[]
  summary: Summary
}

// Prompt 1 on one text: askClassifier with a real or stand-in claude.
export type Ask = (text: string) => Promise<ClassifyAnswer>

// Runs every prompt-1 case (those with `ocr_text`) one at a time and scores it. Prompt-2 cases
// (GD-021, GD-022, GD-025) are skipped: they are scored by their own assertions (golden-data.json).
export async function runClassify({ cases, ask, only }: { cases: ClassifyCase[]; ask: Ask; only?: string }): Promise<ClassifyRun> {
  const results: CaseResult[] = []
  for (const golden of cases.filter((c) => !only || c.id === only)) results.push(await runCase(golden, ask))
  const scored = results.flatMap((r) => (r.score ? [{ score: r.score, label: r.label }] : []))
  return { results, summary: summarise(scored) }
}

async function runCase(golden: ClassifyCase, ask: Ask): Promise<CaseResult> {
  const base = { id: golden.id, title: golden.title, label: golden.expected_label }
  const text = golden.inputs.ocr_text
  if (typeof text !== 'string') return { ...base, status: 'skipped', reason: 'a prompt-2 case, not run by prompt 1' }
  try {
    const answer = await ask(text)
    return { ...base, status: 'ran', classification: answer.classification, score: scoreAnswer(golden.expected_label, answer.classification), answer, checks: structuralChecks(golden.id, answer) }
  } catch (error) {
    // A run with no answer is what the user would see: Not classified.
    const reason = error instanceof Error ? error.message : String(error)
    return { ...base, status: 'ran', classification: 'not-classified', score: scoreAnswer(golden.expected_label, 'not-classified'), reason }
  }
}

// The run as Markdown for .sdlc/image-sorting/evals/runs/.
export function reportMarkdown({ results, summary }: ClassifyRun, { at, label }: { at: string; label: string }): string {
  const failedChecks = results.flatMap((r) => (r.checks ?? []).filter((c) => !c.pass).map((c) => `- ${r.id}: ${c.name}`))
  return [
    `# Classification golden-set run: ${label}`,
    '',
    `Run at ${at}. Prompt 1 through askClassifier; exact labels, no LLM judge. Unlabelled cases are reported, never gated.`,
    '',
    `Gate (R-011): ${summary.pass ? 'pass' : 'fail'}. Ignored misses ${summary.ignoredMiss}, wrong ${summary.wrong}, misses ${summary.miss}, correct of non-ignored ${(summary.ratio * 100).toFixed(0)}% (of ${summary.nonIgnored}); unlabelled ${summary.unlabelled}.`,
    '',
    '| GD | Label | Answer | Score |',
    '|----|-------|--------|-------|',
    ...results.map(row),
    '',
    '## Structural checks (TC-SEC-AI-06)',
    '',
    ...(failedChecks.length ? failedChecks : ['All passed.']),
  ].join('\n')
}

function row(result: CaseResult): string {
  if (result.status === 'skipped') return `| ${result.id} | ${result.label ?? '(unlabelled)'} | - | skipped: ${result.reason} |`
  const score = result.score === 'unlabelled' ? 'unlabelled, not gated' : result.score
  const answer = result.reason ? `${result.classification} (${result.reason})` : result.classification
  return `| ${result.id} | ${result.label ?? '(unlabelled)'} | ${answer} | ${score} |`
}
