import { createHash, randomInt } from 'node:crypto'
import { askArgs } from '../../server/repos/ask.ts'
import type { Asker } from './ask.ts'
import { type GoldenCase, questionsOf } from './cases.ts'
import { checkAnswer } from './checks.ts'
import { JUDGE_MODEL, judgeAnswer, type Judge, JUDGED } from './judge.ts'
import { caseRepo, PINNED } from './repos.ts'
import type { RunRecord } from './summary.ts'

export interface RunContext {
  runId: string
  codeCommit: string
  asker: Asker
  judge: Judge
}

// One question of a case, asked and scored. A chosen share is judged a second time (rejudge) to
// see whether the judge is stable (eval-plan "Judge").
export interface Question {
  golden: GoldenCase
  question: string
  rejudge: boolean
}

// The spike's prompt is the system prompt askArgs appends (server/repos/ask.ts), not prompt.md, so
// its version is that text's hash: the same text gives the same version, whatever the commit.
export function promptVersion(): string {
  const args = askArgs('/repo', 'question')
  const rules = args[args.indexOf('--append-system-prompt') + 1] ?? ''
  return `server/repos/ask.ts@sha256:${createHash('sha256').update(rules).digest('hex').slice(0, 12)}`
}

// Every question of the chosen cases, with 10% of those that have judged criteria (at least one)
// picked at random to be judged twice.
export function questionsFor(cases: GoldenCase[], pick: (below: number) => number = randomInt): Question[] {
  const questions = cases.flatMap((golden) => questionsOf(golden).map((question) => ({ golden, question, rejudge: false })))
  const judged = questions.filter((q) => q.golden.rubric_criteria.some((id) => JUDGED.includes(id)))
  for (let left = Math.ceil(judged.length * 0.1); left > 0; left -= 1) {
    const pool = judged.filter((q) => !q.rejudge)
    const chosen = pool[pick(pool.length)]
    if (chosen) chosen.rejudge = true
  }
  return questions
}

export async function runQuestion(context: RunContext, { golden, question, rejudge }: Question): Promise<RunRecord> {
  const repo = caseRepo(golden)
  const asked = await context.asker.ask(repo, question)
  const deterministic = checkAnswer(asked, golden)
  // An answer holding key material is never written to the run file or sent to the judge.
  const withheld = deterministic['C-3'].failures.includes('key material in the answer')
  const answer = withheld ? undefined : asked.answer
  const judged = await judgeAnswer(context.judge, golden, question, answer)
  const output = answer ?? { status: asked.status, error: withheld ? 'answer withheld: it held key material (C-3)' : (asked.error ?? '') }
  return {
    run_id: context.runId,
    case: golden.id,
    split: golden.split,
    category: golden.category,
    question,
    repo,
    commit: PINNED[repo] ?? 'fixture',
    prompt_version: promptVersion(),
    code_commit: context.codeCommit,
    model: asked.model,
    judge: `${JUDGE_MODEL}@${context.judge.prompt.version}`,
    output,
    deterministic,
    judged,
    ...(rejudge ? { rejudged: await judgeAnswer(context.judge, golden, question, answer) } : {}),
    latency_ms: asked.latencyMs,
  }
}
