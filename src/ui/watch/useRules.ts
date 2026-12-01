import { useEffect, useState } from 'react'
import { parseRules, type Rule } from '../../rules'
import { logFailure } from '../logFailure'

export type RulesState = { status: 'loading' } | { status: 'ready'; rules: Rule[] } | { status: 'error'; message: string }

// The served default rules, read once when the panel opens. Re-reading on each Classify, a
// custom file and the invalid-rules screen belong to T-012; a rules problem is only reported here.
export function useRules(): RulesState {
  const [state, setState] = useState<RulesState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    loadRules().then(
      (next) => !cancelled && setState(next),
      (error: unknown) => {
        logFailure('Could not read the viewing rules.', error)
        if (!cancelled) setState({ status: 'error', message: 'Could not load the viewing rules.' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [])
  return state
}

async function loadRules(): Promise<RulesState> {
  const response = await fetch('rules/viewing-rules.md')
  if (!response.ok) return { status: 'error', message: 'Could not load the viewing rules.' }
  const parsed = parseRules(await response.text())
  if (parsed.ok) return { status: 'ready', rules: parsed.rules }
  const where = parsed.error.row > 0 ? `row ${parsed.error.row}` : 'file'
  return { status: 'error', message: `Rules error, ${where}: ${parsed.error.message}` }
}
