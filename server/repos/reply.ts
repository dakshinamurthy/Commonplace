import type { Citation, RepoAnswer, TraceStep } from '../../src/repos/answer.ts'
import { readStepAnswer } from '../recipes/claude.ts'
import { SESSION_TOOLS } from './ask.ts'
import { MAX_CHUNK_LINES } from './chunker.ts'
import type { Chunk } from './indexDb.ts'

const MAX_SUMMARY = 2000
// A whole chunk at most (MAX_CHUNK_LINES): a smaller cap cut the calls at the end of long methods
// from what the user and the judge saw (T-004 eval 2026-12-06T04-09Z-8ba3a9, GD-024).
const MAX_CODE_LINES = MAX_CHUNK_LINES
const MAX_LINE = 240

// What Claude Code answered, checked against the chunks it was given (design D-11, security F-7).
// This module is pure: it reads no file, so no path an answer names can make the helper open one.
// The session must have had no tool but StructuredOutput (else readStepAnswer throws), the answer
// must have the asked-for shape, and a citation counts as found only when its file is exactly a
// given chunk's file and its lines overlap that chunk; the code shown comes from the chunk itself.
export function readRepoReply(printed: string, chunks: Chunk[]): RepoAnswer {
  const answered = readStepAnswer(printed, SESSION_TOOLS)
  const body = parseObject(structuredOutput(printed) ?? answered)
  const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, MAX_SUMMARY) : ''
  if (!summary || !Array.isArray(body.steps) || !Array.isArray(body.sources)) throw new Error('Claude Code answered in the wrong shape')
  const steps = body.steps.slice(0, 40).map((step) => readStep(parseObject(step), chunks))
  const sources = body.sources.slice(0, 20).map((source) => cite(parseObject(source), chunks))
  return { summary, steps, sources }
}

function readStep(step: Record<string, unknown>, chunks: Chunk[]): TraceStep {
  return {
    module: text(step.module),
    function: text(step.function),
    what: text(step.what),
    next: text(step.next),
    loopsBackTo: Number.isInteger(step.loops_back_to) ? Number(step.loops_back_to) : 0,
    cite: cite(step, chunks),
  }
}

function cite(value: Record<string, unknown>, chunks: Chunk[]): Citation {
  const file = text(value.file).replace(/^\.\//, '')
  const lines = text(value.lines)
  const range = lineRange(lines)
  const chunk = range && chunks.find((given) => given.file === file && given.startLine <= range.to && range.from <= given.endLine)
  if (!range || !chunk) return { file, lines, found: false, code: '' }
  return { file, lines, found: true, code: citedCode(chunk, range) }
}

interface LineRange {
  from: number
  to: number
}

// "12" or "12-20", whole numbers with from ≤ to; anything else ("abc", "5-1") cites nothing.
function lineRange(lines: string): LineRange | undefined {
  const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(lines)
  if (!match) return undefined
  const from = Number(match[1])
  const to = match[2] === undefined ? from : Number(match[2])
  return from >= 1 && from <= to ? { from, to } : undefined
}

// The cited lines that fall inside the chunk, taken from the chunk's own text.
function citedCode(chunk: Chunk, { from, to }: LineRange): string {
  const first = Math.max(from, chunk.startLine)
  const last = Math.min(to, chunk.endLine, first + MAX_CODE_LINES - 1)
  return chunk.text
    .split('\n')
    .slice(first - chunk.startLine, last - chunk.startLine + 1)
    .map((line) => line.slice(0, MAX_LINE))
    .join('\n')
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
    return undefined // not JSON: read as no value
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 600) : ''
}
