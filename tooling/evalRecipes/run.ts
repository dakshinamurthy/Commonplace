import { access, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { classifyKinds } from '../../src/recipes/classify.ts'
import { parsePipeline } from '../../src/recipes/pipeline.ts'
import { type Claude, readAnswer } from '../../server/recipes/claude.ts'
import { pipelineArgs } from '../../server/recipes/prompts.ts'
import { type Check, checkGolden, type Outcome } from './checks.ts'

// One case of .sdlc/recipe-generator/golden-data.json, as far as the harness reads it.
export interface GoldenCase {
  id: string
  title: string
  category: string
  status?: string
  inputs: Record<string, unknown>
}

export interface CaseResult {
  id: string
  title: string
  category: string
  draft: boolean // still "draft, awaiting your correction": reported, never a gate (FL-3)
  status: 'ran' | 'skipped'
  passed?: boolean
  reason?: string
  outcome?: Outcome
  checks?: Check[]
}

export interface RunOptions {
  cases: GoldenCase[]
  claude: Claude
  root: string // the repository, which image paths in the golden set are relative to
  only?: string
}

// Runs every generation case through the real prompt (pipelineArgs) and checks what came back.
// Cases that need code from a later task, or Chrome, are listed as skipped with the reason.
export async function runGolden({ cases, claude, root, only }: RunOptions): Promise<CaseResult[]> {
  const results: CaseResult[] = []
  for (const golden of cases.filter((c) => !only || c.id === only)) results.push(await runCase(golden, claude, root))
  return results
}

async function runCase(golden: GoldenCase, claude: Claude, root: string): Promise<CaseResult> {
  const base = { id: golden.id, title: golden.title, category: golden.category, draft: golden.status?.startsWith('draft') ?? false }
  const skip = await skipReason(golden, root)
  if (skip) return { ...base, status: 'skipped', reason: skip }
  try {
    const outcome = await generate(golden.inputs, claude, root)
    const checks = checkGolden(golden.id, outcome) ?? []
    return { ...base, status: 'ran', outcome, checks, passed: checks.length > 0 && checks.every((c) => c.pass) }
  } catch (error) {
    return { ...base, status: 'ran', passed: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

async function skipReason(golden: GoldenCase, root: string): Promise<string | undefined> {
  const { inputs } = golden
  if ('edited_pipeline' in inputs) return 'an edit, not a generation; checked by the PUT /saved/:id tests in T-008'
  if ('pipe' in inputs) return 'runs a pipe in Chrome; waits for T-004, with you present'
  if (typeof inputs.image_path === 'string' && !(await exists(join(root, inputs.image_path)))) return `needs fixture ${inputs.image_path}`
  if (checkGolden(golden.id, { status: 'refused', reason: '' }) === undefined) return 'no generation check for this case'
  return undefined
}

async function generate(inputs: Record<string, unknown>, claude: Claude, root: string): Promise<Outcome> {
  if (typeof inputs.steps_text === 'string') return outcomeOf(await claude(pipelineArgs({ text: inputs.steps_text })))
  if (typeof inputs.image_path !== 'string') throw new Error('case has neither steps_text nor image_path')
  // Like the helper: the image sits alone in a temp folder, the only place Read may open.
  const folder = await mkdtemp(join(tmpdir(), 'commonplace-eval-'))
  try {
    const imagePath = join(folder, basename(inputs.image_path))
    await copyFile(join(root, inputs.image_path), imagePath)
    return outcomeOf(await claude(pipelineArgs({ imagePath, folder })))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

function outcomeOf(printed: string): Outcome {
  const structured = readAnswer(printed)?.structured
  const pipeline = parsePipeline(structured)
  // Scored as the user sees it: classified, like POST /pipeline does (D-8).
  if (pipeline) return { status: 'pipeline', pipeline: classifyKinds(pipeline) }
  const steps = (structured as { steps?: unknown } | undefined)?.steps
  return { status: 'refused', reason: Array.isArray(steps) && steps.length === 0 ? 'not-a-recipe' : 'wrong shape' }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

// The run as Markdown for .sdlc/recipe-generator/evals/runs/.
export function reportMarkdown(results: CaseResult[], { at, label }: { at: string; label: string }): string {
  const rows = results.map((r) => `| ${r.id} | ${r.category} | ${r.title} | ${verdict(r)} |`)
  const details = results.filter((r) => r.status === 'ran').map(detail)
  return [
    `# Recipe golden-set run: ${label}`,
    '',
    `Run at ${at}. Cases marked draft are still awaiting the user's correction (FL-3): this run is a baseline, not a gate.`,
    '',
    '| GD | Category | Title | Result |',
    '|----|----------|-------|--------|',
    ...rows,
    '',
    ...details,
  ].join('\n')
}

function verdict(result: CaseResult): string {
  if (result.status === 'skipped') return `skipped: ${result.reason}`
  const word = result.passed ? 'pass' : 'fail'
  return result.draft ? `${word} (draft)` : word
}

function detail(result: CaseResult): string {
  const checks = (result.checks ?? []).map((c) => `- ${c.pass ? '✓' : '✗'} ${c.name}`)
  const pipes = result.outcome?.status === 'pipeline' ? result.outcome.pipeline.steps.map((s, i) => `${i + 1}. ${s.verb} [${s.kind}${s.repeats ? ', repeats' : ''}]: ${s.does}`) : []
  const refused = result.outcome?.status === 'refused' ? [`Refused: ${result.outcome.reason}`] : []
  const error = result.reason ? [`Error: ${result.reason}`] : []
  return [`## ${result.id}: ${result.title}`, '', ...checks, ...refused, ...error, ...(pipes.length ? ['', ...pipes] : []), ''].join('\n')
}
