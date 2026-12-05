import type { Pipeline } from './pipeline'
import type { RunView } from './run'
import type { Schedule } from './schedule'

// A saved recipe, shown as a widget card (D3). It lives on this computer's disk under ~/.commonplace,
// written by the local helper (2026-12-04); inputs are asked once (D5). `schedule` is set only while
// the user has turned it on, and then a launchd job runs the recipe (technical-design.md D-6, D-16).
export interface Recipe {
  id: string
  pipeline: Pipeline
  inputs: Record<string, string>
  createdAt: string
  schedule?: Schedule
  lastRun?: LastRun
  activeRun?: RunView // a run still going or waiting, so a reloaded card picks it up (R-010)
}

export interface LastRun {
  at: string
  outcome: 'done' | 'stopped' | 'failed'
  result: string // the last step's output
  found: string[] // every finished step's output, in order
  reason?: string // why it stopped or failed, shown on the card
}
