// What the app sees of a recipe run: where it is, and what each finished step found.
// `waiting` means the step at `step` asks first and the run is paused for the user's yes.
export type RunStatus = 'running' | 'waiting' | 'done' | 'stopped' | 'failed'

export interface RunView {
  id: string
  status: RunStatus
  step: number
  found: string[]
}

const STATUSES: RunStatus[] = ['running', 'waiting', 'done', 'stopped', 'failed']

export function parseRunView(value: unknown): RunView | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { id, status, step, found } = value as Record<string, unknown>
  if (typeof id !== 'string' || !STATUSES.includes(status as RunStatus) || typeof step !== 'number') return undefined
  if (!Array.isArray(found) || !found.every((f) => typeof f === 'string')) return undefined
  return { id, status: status as RunStatus, step, found }
}
