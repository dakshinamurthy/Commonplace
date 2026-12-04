import type { Pipeline } from './pipeline'

// A saved recipe, shown as a widget card (D3). It lives on this computer's disk under ~/.commonplace,
// written by the local helper (2026-12-04); inputs are asked once (D5); the schedule is saved but
// runs only when the user presses Run (D4).
export interface Recipe {
  id: string
  pipeline: Pipeline
  inputs: Record<string, string>
  createdAt: string
  lastRun?: LastRun
}

export interface LastRun {
  at: string
  outcome: 'done' | 'stopped' | 'failed'
  result: string // the last step's output
  found: string[] // every finished step's output, in order
}
