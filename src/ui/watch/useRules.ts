import { useState, useSyncExternalStore } from 'react'
import type { Rule } from '../../rules'
import { type CustomRules, loadRules, readCustomRules } from './loadRules'

// A custom rules file, held in memory for this tab only: never stored, gone on reload (R-014, D-12).
// It lives here, not in the panel, so closing and reopening the panel keeps it.
let held: CustomRules | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function hold(next: CustomRules): void {
  held = next
  for (const listener of listeners) listener()
}

// The rules for the Worth watching? panel. `current` reads them for one Classify (the served file
// again, or the custom file) and shows any problem; it returns nothing then, so there is no
// verdict, and the rules from an earlier Classify are never used instead (R-015, D-22).
export function useRules() {
  const custom = useSyncExternalStore(subscribe, () => held)
  const [error, setError] = useState<string>()

  async function chooseFile(file: File): Promise<void> {
    const loaded = await readCustomRules(file)
    hold(loaded)
    setError(loaded.result.ok ? undefined : loaded.result.message)
  }

  async function current(): Promise<Rule[] | undefined> {
    const result = await loadRules(held)
    setError(result.ok ? undefined : result.message)
    return result.ok ? result.rules : undefined
  }

  return { custom, error, chooseFile, current }
}
