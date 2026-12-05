import { useEffect, useState } from 'react'
import { answerRun, getRun, RUN_NOT_WAITING, startRun } from '../../recipes/api'
import type { Recipe } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'
import { notifyRecipesChanged } from './useRecipes'

const POLL_MS = 1000

const isActive = (run: RunView | undefined) => run?.status === 'running' || run?.status === 'waiting'

// One run of a recipe on its widget: start it, poll the helper while it works, answer a pipe that
// asks. Runs live on disk (D-2), so a run still going or waiting after a reload, or one a schedule
// started, comes back with the recipe and shows here.
export function useRun(recipe: Recipe) {
  const [run, setRun] = useState<RunView | undefined>(recipe.activeRun)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (recipe.activeRun) setRun((current) => (isActive(current) ? current : recipe.activeRun))
  }, [recipe.activeRun])

  useEffect(() => {
    if (run?.status !== 'running') return
    const timer = setTimeout(() => void getRun(run.id).then(setRun, fail), POLL_MS)
    return () => clearTimeout(timer)
  }, [run])

  // Waiting or ended: the card's last run and the tab's waiting count read the change.
  useEffect(() => {
    if (run && run.status !== 'running') notifyRecipesChanged()
  }, [run])

  function fail(failure: unknown) {
    const message = failure instanceof Error ? failure.message : String(failure)
    setError(message)
    setRun(undefined)
    if (message === RUN_NOT_WAITING) notifyRecipesChanged()
  }

  const start = () => {
    setError(undefined)
    startRun(recipe.id).then(setRun, fail)
  }
  const answer = (allow: boolean) => {
    if (!run) return
    setError(undefined)
    answerRun(run.id, allow)
      .then(() => getRun(run.id))
      .then(setRun, fail)
  }
  return { run, active: isActive(run), error, start, answer }
}
