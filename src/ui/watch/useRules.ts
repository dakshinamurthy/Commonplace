import { useState, useSyncExternalStore } from 'react'
import type { Rule } from '../../rules'
import { type CustomRules, loadRules, readCustomRules, type RulesResult } from './loadRules'

// A custom rules file, held in memory for this tab only: never stored, gone on reload (R-014, D-12).
// It lives here, not in the panel, so closing and reopening the panel keeps it.
let held: CustomRules | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function changed(): void {
  for (const listener of listeners) listener()
}

// Reads a picked file and holds what it gave, a refused file too (so Classify shows its error).
export async function holdCustomRules(file: File): Promise<CustomRules> {
  held = await readCustomRules(file)
  changed()
  return held
}

// Drops the held file, even a refused one: the next Classify reads the default rules (R-014).
export function dropCustomRules(): void {
  held = undefined
  changed()
}

// The rules for one Classify: the held custom file, else the default rules read right now.
export function loadHeldRules(): Promise<RulesResult> {
  return loadRules(held)
}

// The rules for the Worth watching? panel. `current` reads them for one Classify (the served file
// again, or the custom file) and shows any problem; it returns nothing then, so there is no
// verdict, and the rules from an earlier Classify are never used instead (R-015, D-22).
export function useRules() {
  const custom = useSyncExternalStore(subscribe, () => held)
  const [error, setError] = useState<string>()

  async function chooseFile(file: File): Promise<void> {
    const loaded = await holdCustomRules(file)
    setError(loaded.result.ok ? undefined : loaded.result.message)
  }

  function useDefault(): void {
    dropCustomRules()
    setError(undefined) // an error that came from the dropped file goes with it
  }

  async function current(): Promise<Rule[] | undefined> {
    const result = await loadHeldRules()
    setError(result.ok ? undefined : result.message)
    return result.ok ? result.rules : undefined
  }

  return { custom, error, chooseFile, useDefault, current }
}
