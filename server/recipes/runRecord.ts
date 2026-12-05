import { type Pipeline, parsePipeline } from '../../src/recipes/pipeline.ts'
import type { RunStatus, RunTrigger, RunView } from '../../src/recipes/run.ts'

// A run as it is written to runs/<recipe id>/<run id>.json (technical-design.md D-2, D-10). It
// carries its own pipeline and inputs, so any process can resume it and an edit never changes it.
export interface RunRecord {
  id: string
  recipeId: string
  at: string
  trigger: RunTrigger
  status: RunStatus
  step: number
  found: string[]
  pipeline: Pipeline
  inputs: Record<string, string>
  updatedAt: string // every write; a running record quiet for 2 h was cut short (D-19)
  waitingSince?: string
  reason?: string
}

export const REASON = {
  stopped: 'Stopped at your no',
  noAnswer: 'No answer in 24 hours',
  interrupted: 'Interrupted',
} as const

const NO_ANSWER_MS = 24 * 60 * 60 * 1000 // D-3
const QUIET_MS = 2 * 60 * 60 * 1000 // D-19: 12 pipes × 10 min
const STATUSES: RunStatus[] = ['running', 'waiting', 'done', 'stopped', 'failed']
const NO_PIPELINE: Pipeline = { title: '', summary: '', schedule: '', inputs: [], steps: [] }

// A saved run as it stands at `now`. There is no timer: every read stops a run that waited over
// 24 h, and fails one that went quiet for over 2 h (D-3, D-19). A file from before runs could
// resume has no pipeline; if it never ended, it reads as interrupted and is never resumed (TC-022).
export function readRunRecord(saved: Record<string, unknown>, now: Date): RunRecord | undefined {
  if (!isRunFile(saved)) return undefined
  const pipeline = parsePipeline(saved.pipeline)
  const { id, recipeId, at, status, step, found } = saved
  const record: RunRecord = {
    id, recipeId, at, status, step, found,
    updatedAt: text(saved.updatedAt) ?? saved.at,
    trigger: saved.trigger === 'schedule' ? 'schedule' : 'app',
    pipeline: pipeline ?? NO_PIPELINE,
    inputs: (saved.inputs ?? {}) as Record<string, string>,
    waitingSince: text(saved.waitingSince),
    reason: text(saved.reason),
  }
  return settled(withoutEmpty(record), pipeline !== undefined, now)
}

type RunFile = Pick<RunRecord, 'id' | 'recipeId' | 'at' | 'status' | 'step' | 'found'> & Record<string, unknown>

function isRunFile(saved: Record<string, unknown>): saved is RunFile {
  const { id, recipeId, at, status, step, found } = saved
  const named = typeof id === 'string' && typeof recipeId === 'string' && typeof at === 'string'
  return named && STATUSES.includes(status as RunStatus) && typeof step === 'number' && isTexts(found)
}

function settled(record: RunRecord, resumable: boolean, now: Date): RunRecord {
  const unfinished = record.status === 'running' || record.status === 'waiting'
  if (unfinished && !resumable) return ended(record, 'failed', REASON.interrupted)
  if (record.status === 'waiting' && age(now, record.waitingSince, record.updatedAt, record.at) > NO_ANSWER_MS) return ended(record, 'stopped', REASON.noAnswer)
  if (record.status === 'running' && age(now, record.updatedAt, record.at) > QUIET_MS) return ended(record, 'failed', REASON.interrupted)
  return record
}

// Time since the first of these that is a real time. None at all counts as too old: a broken time
// once gave NaN, and a waiting run never expired (review R-5).
function age(now: Date, ...times: (string | undefined)[]): number {
  const known = times.map((time) => Date.parse(time ?? '')).find((time) => Number.isFinite(time))
  return known === undefined ? Number.POSITIVE_INFINITY : now.getTime() - known
}

function ended(record: RunRecord, status: 'stopped' | 'failed', reason: string): RunRecord {
  return { ...notWaiting(record), status, reason }
}

// The record without its waitingSince: it waits no longer.
export function notWaiting(record: RunRecord): RunRecord {
  const copy = { ...record }
  delete copy.waitingSince
  return copy
}

function withoutEmpty(record: RunRecord): RunRecord {
  const copy = { ...record }
  if (copy.waitingSince === undefined) delete copy.waitingSince
  if (copy.reason === undefined) delete copy.reason
  return copy
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

// What the app sees: never the inputs; the asking pipe when the run waits (D-25).
export function runView({ id, recipeId, status, step, found, trigger, reason, waitingSince, pipeline }: RunRecord): RunView {
  const view: RunView = { id, recipeId, status, step, found: [...found], trigger }
  if (reason) view.reason = reason
  const pipe = pipeline.steps[step]
  if (status === 'waiting' && pipe) {
    view.waitingSince = waitingSince
    view.asking = { verb: pipe.verb, does: pipe.does, ...(pipe.raisedBy && { raisedBy: pipe.raisedBy }) }
  }
  return view
}

function isTexts(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
