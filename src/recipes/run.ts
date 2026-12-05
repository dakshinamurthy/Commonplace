// What the app sees of a recipe run: where it is, and what each finished step found.
// `waiting` means the step at `step` asks first and the run is paused, on disk, for the user's yes.
export type RunStatus = 'running' | 'waiting' | 'done' | 'stopped' | 'failed'
export type RunTrigger = 'app' | 'schedule' // Run on the card, or the recipe's launchd job

// The pipe a waiting run asks about, from the run's own copy of the pipeline (D-10), so Allow once
// says exactly what will happen (D-25): its full sentence and, when raised, the word that raised it.
export interface Asking {
  verb: string
  does: string
  raisedBy?: string
}

export interface RunView {
  id: string
  recipeId: string
  status: RunStatus
  step: number
  found: string[]
  trigger: RunTrigger
  reason?: string // why a run stopped or failed: "Stopped at your no", "No answer in 24 hours", "Interrupted", …
  waitingSince?: string
  asking?: Asking
}

const STATUSES: RunStatus[] = ['running', 'waiting', 'done', 'stopped', 'failed']

export function parseRunView(value: unknown): RunView | undefined {
  if (!isRunShape(value)) return undefined
  const { id, recipeId, status, step, found, trigger, reason, waitingSince, asking } = value
  const view: RunView = { id, recipeId, status, step, found, trigger: trigger === 'schedule' ? 'schedule' : 'app' }
  if (typeof reason === 'string') view.reason = reason
  if (typeof waitingSince === 'string') view.waitingSince = waitingSince
  const parsedAsking = parseAsking(asking)
  if (parsedAsking) view.asking = parsedAsking
  return view
}

type RunShape = Pick<RunView, 'id' | 'recipeId' | 'status' | 'step' | 'found'> & Record<string, unknown>

function isRunShape(value: unknown): value is RunShape {
  if (typeof value !== 'object' || value === null) return false
  const { id, recipeId, status, step, found } = value as Record<string, unknown>
  const named = typeof id === 'string' && typeof recipeId === 'string'
  return named && STATUSES.includes(status as RunStatus) && typeof step === 'number' && Array.isArray(found) && found.every((f) => typeof f === 'string')
}

function parseAsking(value: unknown): Asking | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { verb, does, raisedBy } = value as Record<string, unknown>
  if (typeof verb !== 'string' || typeof does !== 'string') return undefined
  return typeof raisedBy === 'string' ? { verb, does, raisedBy } : { verb, does }
}
