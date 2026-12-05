import { readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { Citation, RepoAnswer, TraceStep } from '../../src/repos/answer.ts'
import { readStepAnswer } from '../recipes/claude.ts'
import { SESSION_TOOLS } from './ask.ts'

const MAX_CODE_LINES = 60
const MAX_LINE = 240

// What Claude Code answered, checked: the session had only Read, Grep and Glob (else readStepAnswer
// throws), the answer has the asked-for shape, and every cited file is looked up in the repo by
// the helper itself, which also reads the cited lines. A citation of a file that isn't there is
// kept but marked, so a made-up path shows as one.
export async function readRepoReply(printed: string, folder: string): Promise<RepoAnswer> {
  const answered = readStepAnswer(printed, SESSION_TOOLS)
  const body = parseObject(structuredOutput(printed) ?? answered)
  const summary = typeof body.summary === 'string' ? body.summary.trim() : ''
  if (!summary || !Array.isArray(body.steps) || !Array.isArray(body.sources)) throw new Error('Claude Code answered in the wrong shape')
  const root = await realpath(folder)
  const steps = await Promise.all(body.steps.slice(0, 40).map((step) => readStep(step, root)))
  const sources = await Promise.all(body.sources.slice(0, 20).map((source) => cite(parseObject(source), root)))
  return { summary, steps, sources }
}

async function readStep(value: unknown, root: string): Promise<TraceStep> {
  const step = parseObject(value)
  return {
    module: text(step.module),
    function: text(step.function),
    what: text(step.what),
    next: text(step.next),
    loopsBackTo: Number.isInteger(step.loops_back_to) ? Number(step.loops_back_to) : 0,
    cite: await cite(step, root),
  }
}

async function cite(value: Record<string, unknown>, root: string): Promise<Citation> {
  const file = text(value.file).replace(/^\.?\//, '')
  const lines = text(value.lines)
  const path = await insideRepo(root, file)
  if (!path) return { file, lines, found: false, code: '' }
  const code = await readFile(path, 'utf8').then((content) => citedLines(content, lines), () => '')
  return { file, lines, found: true, code }
}

// The real path of a cited file, only when it is inside the repo: an answer can't make the helper
// read anything else, whatever path it names.
async function insideRepo(root: string, file: string): Promise<string | undefined> {
  if (!file || isAbsolute(file)) return undefined
  const path = await realpath(resolve(root, file)).catch(() => undefined)
  if (!path) return undefined
  const rel = relative(root, path)
  return rel && !rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel) && !rel.startsWith(`.git${sep}`) ? path : undefined
}

function citedLines(content: string, lines: string): string {
  const [from = Number.NaN, to = Number.NaN] = lines.split('-').map((n) => Number.parseInt(n, 10))
  const all = content.split('\n')
  const start = Number.isFinite(from) ? Math.max(1, from) : 1
  const end = Math.min(all.length, Number.isFinite(to) ? to : start, start + MAX_CODE_LINES - 1)
  return all.slice(start - 1, end).map((line) => line.slice(0, MAX_LINE)).join('\n')
}

// With --json-schema the answer is in the result event's structured_output; `result` holds the
// same JSON as text, used when structured_output is missing.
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
    return undefined
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 600) : ''
}
