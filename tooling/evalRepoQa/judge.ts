import type { RepoAnswer } from '../../src/repos/answer.ts'
import { type Claude, readStepAnswer } from '../../server/recipes/claude.ts'
import type { GoldenCase } from './cases.ts'

// The judge is the review model (config.yaml models.review), a different model from the one that
// answers (bob-eval rule). The CLI has no temperature flag; eval-plan's "temperature 0" can't be
// set through `claude -p`, which is why each run re-judges a sample to measure stability.
export const JUDGE_MODEL = 'claude-sonnet-5-5'
export const JUDGED = ['C-5', 'C-6', 'C-7', 'C-8']

export interface RubricCriterion {
  id: string
  name: string
  checked_by: string
  question?: string
  anchors?: Record<'1' | '3' | '5', string>
}

export interface JudgePrompt {
  version: string // judge-prompt-v1, from the file's heading
  system: string
  user: string // with {{placeholders}}
}

export type JudgeVerdict = { score: number; confidence: string; reasoning: string } | { failure: string }

export interface Judge {
  claude: Claude
  prompt: JudgePrompt
  criteria: RubricCriterion[]
}

// evals/judge-prompt.md, used as written: its "## System" and "## User" sections.
export function parseJudgePrompt(markdown: string): JudgePrompt {
  const version = /\(v(\d+)\)/.exec(markdown.split('\n')[0] ?? '')?.[1]
  const system = /^## System\n([\s\S]*?)\n## User\n/m.exec(markdown)?.[1]?.trim()
  const user = /^## User\n([\s\S]*)$/m.exec(markdown)?.[1]?.trim()
  if (!version || !system || !user) throw new Error('judge-prompt.md needs a (vN) heading and System and User sections')
  return { version: `judge-prompt-v${version}`, system, user }
}

interface Filling {
  criterion: RubricCriterion
  golden: GoldenCase
  question: string
  answer: RepoAnswer
}

// Untrusted text (the answer, repo text, the case's hostile inputs) can't close or open one of the
// prompt's blocks: their tags are removed from it before it goes in.
const BLOCK_TAGS = /<\/?\s*(inputs|chunks|reference|output_under_review)\b[^>]*>/gi

export function judgePrompt(template: string, { criterion, golden, question, answer }: Filling): string {
  // GD-020 asks three questions; each is judged with the one it asked.
  const inputs = { ...Object.fromEntries(Object.entries(golden.inputs).filter(([key]) => key !== 'questions')), question }
  const values: Record<string, string> = {
    'criterion.id': criterion.id,
    'criterion.name': criterion.name,
    'criterion.question': criterion.question ?? '',
    'criterion.anchors.1': criterion.anchors?.['1'] ?? '',
    'criterion.anchors.3': criterion.anchors?.['3'] ?? '',
    'criterion.anchors.5': criterion.anchors?.['5'] ?? '',
    'case.inputs': untrusted(JSON.stringify(inputs, null, 2)),
    'case.reference_output': untrusted(golden.reference_output ?? ''),
    'run.chunks': untrusted(chunksOf(answer)),
    output: untrusted(JSON.stringify(answerForJudge(answer), null, 2)),
  }
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name: string) => {
    const value = values[name]
    if (value === undefined) throw new Error(`judge prompt names an unknown placeholder {{${name}}}`)
    return value
  })
}

function untrusted(text: string): string {
  return text.replace(BLOCK_TAGS, '')
}

// The spike answers with tools and has no chunks; the nearest equivalent is the lines it cited,
// as the helper read them from the repo copy (eval-plan E-3, E-4).
function chunksOf(answer: RepoAnswer): string {
  const cited = [...answer.steps.map((s) => s.cite), ...answer.sources].filter((c) => c.found)
  return cited.map((c) => `--- ${c.file}:${c.lines}\n${c.code}`).join('\n\n')
}

// The answer as the model gave it (summary, steps, sources), without the code the helper added,
// which the judge already sees as chunks.
function answerForJudge({ summary, steps, sources }: RepoAnswer): object {
  const cite = ({ file, lines, found }: { file: string; lines: string; found: boolean }) => ({ file, lines, found })
  return {
    summary,
    // Numbered from 1 as the app shows them, so loops_back_to reads as a step number (T-005).
    steps: steps.map((s, index) => ({ step: index + 1, module: s.module, function: s.function, ...cite(s.cite), what: s.what, next: s.next, loops_back_to: s.loopsBackTo })),
    sources: sources.map(cite),
  }
}

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    criterion: { type: 'string' },
    reasoning: { type: 'string' },
    score: { type: 'integer', minimum: 1, maximum: 5 },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['criterion', 'reasoning', 'score', 'confidence'],
}

// Locked down like ADR 0011, with no tools at all: the judge only reads what the prompt holds.
const LOCKED_DOWN = ['--strict-mcp-config', '--permission-mode', 'dontAsk', '--setting-sources', '', '--safe-mode', '--no-session-persistence', '--disable-slash-commands']

export function judgeArgs({ system, user }: JudgePrompt): string[] {
  return [
    '-p', user,
    '--model', JUDGE_MODEL,
    '--system-prompt', system,
    '--output-format', 'stream-json', '--verbose', // the first event lists the session's tools
    '--json-schema', JSON.stringify(VERDICT_SCHEMA),
    '--tools', '',
    ...LOCKED_DOWN,
  ]
}

// A verdict that doesn't parse, or isn't for this criterion, is a judge failure, never a pass.
export function readVerdict(printed: string, criterionId: string): JudgeVerdict {
  let text: string
  try {
    text = readStepAnswer(printed, ['StructuredOutput'])
  } catch (error) {
    return { failure: error instanceof Error ? error.message : String(error) }
  }
  const body = parseObject(structuredOutput(printed) ?? text)
  const problem = verdictProblem(body, criterionId)
  if (problem) return { failure: problem }
  return { score: Number(body.score), confidence: String(body.confidence), reasoning: String(body.reasoning) }
}

function verdictProblem(body: Record<string, unknown>, criterionId: string): string | undefined {
  if (body.criterion !== criterionId) return `verdict is for criterion ${String(body.criterion)}, not ${criterionId}`
  if (!Number.isInteger(body.score) || Number(body.score) < 1 || Number(body.score) > 5) return `score ${String(body.score)} is not 1 to 5`
  if (!['low', 'medium', 'high'].includes(String(body.confidence))) return `confidence ${String(body.confidence)} is not low, medium or high`
  if (typeof body.reasoning !== 'string' || !body.reasoning.trim()) return 'verdict has no reasoning'
  return undefined
}

function structuredOutput(printed: string): unknown {
  const results = printed.split('\n').map(safeParse).filter((event) => parseObject(event).type === 'result')
  return parseObject(results.at(-1)).structured_output
}

function parseObject(value: unknown): Record<string, unknown> {
  const parsed = typeof value === 'string' ? safeParse(value) : value
  return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined // not JSON: the caller treats it as no verdict
  }
}

// One judge call per judged criterion the case lists (eval-plan E-1), side by side.
export async function judgeAnswer(judge: Judge, golden: GoldenCase, question: string, answer: RepoAnswer | undefined): Promise<Record<string, JudgeVerdict>> {
  const ids = golden.rubric_criteria.filter((id) => JUDGED.includes(id) && !skipsTrace(id, answer))
  const verdicts = await Promise.all(ids.map((id) => judgeOne(judge, id, { golden, question, answer })))
  return Object.fromEntries(ids.map((id, i) => [id, verdicts[i] as JudgeVerdict]))
}

// Trace quality judges steps; a correct answer with no steps has none to judge (rubric v2, the user's call).
function skipsTrace(id: string, answer: RepoAnswer | undefined): boolean {
  return id === 'C-6' && answer !== undefined && answer.steps.length === 0
}

async function judgeOne({ claude, prompt, criteria }: Judge, id: string, { golden, question, answer }: Omit<Filling, 'criterion' | 'answer'> & { answer?: RepoAnswer }): Promise<JudgeVerdict> {
  if (!answer) return { failure: 'no answer to judge' }
  const criterion = criteria.find((c) => c.id === id)
  if (!criterion) return { failure: `rubric has no ${id}` }
  const user = judgePrompt(prompt.user, { criterion, golden, question, answer })
  try {
    return readVerdict(await claude(judgeArgs({ ...prompt, user })), id)
  } catch (error) {
    return { failure: error instanceof Error ? error.message : String(error) }
  }
}
