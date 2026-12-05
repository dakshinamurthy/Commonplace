import { useEffect, useState } from 'react'
import { HELPER_MISSING, waitingRuns } from '../../recipes/api'
import { logFailure } from '../logFailure'
import { RECIPES_CHANGED } from './useRecipes'

// How many recipe runs wait for the user's yes (R-010, technical-design.md D-13). Read on load,
// when the window comes back into focus (a scheduled run may have paused meanwhile), and when a
// recipe changes here. Where there is no helper (the demo) nothing can wait, so it stays 0.
export function useWaitingCount(): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const load = () =>
      waitingRuns().then(
        (runs) => setCount(runs.length),
        (failure: unknown) => {
          if (!(failure instanceof Error && failure.message === HELPER_MISSING)) logFailure('Could not count the waiting runs.', failure)
        },
      )
    void load()
    window.addEventListener('focus', load)
    window.addEventListener(RECIPES_CHANGED, load)
    return () => {
      window.removeEventListener('focus', load)
      window.removeEventListener(RECIPES_CHANGED, load)
    }
  }, [])
  return count
}

export function recipesTabLabel(waiting: number): string {
  return waiting > 0 ? `Recipes · ${waiting} waiting` : 'Recipes'
}
