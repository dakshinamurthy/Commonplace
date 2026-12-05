import { useEffect, useState } from 'react'
import { answerRun, getRun, RUN_ALREADY_GOING, RUN_GONE, RUN_NOT_WAITING, startRun } from '../../recipes/api'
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

  usePolling(run, setRun, setError, fail)

  // Waiting or ended: the card's last run and the tab's waiting count read the change.
  useEffect(() => {
    if (run && run.status !== 'running') notifyRecipesChanged()
  }, [run])

  // Any other failure keeps the run beside its error. A run no longer waiting is dropped and read
  // again from the recipe, as is one a second tab already started.
  function fail(failure: unknown) {
    const message = messageOf(failure)
    setError(message)
    if (message === RUN_NOT_WAITING || message === RUN_GONE) setRun(undefined)
    if (message === RUN_NOT_WAITING || message === RUN_GONE || message === RUN_ALREADY_GOING) notifyRecipesChanged()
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

// Reads a running run every second. A failed read keeps the run, says what went wrong and tries
// again: the run goes on in the helper whatever this request did (review R-15). A run that is gone
// is handed to `gone` and polled no more (review D-4).
function usePolling(run: RunView | undefined, setRun: (run: RunView) => void, setError: (error: string | undefined) => void, gone: (failure: unknown) => void) {
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (run?.status !== 'running') return
    const polled = (next: RunView) => {
      setError(undefined)
      setRun(next)
    }
    const failed = (failure: unknown) => {
      if (messageOf(failure) === RUN_GONE) return gone(failure)
      setError(messageOf(failure))
      setAttempt((count) => count + 1)
    }
    const timer = setTimeout(() => void getRun(run.id).then(polled, failed), POLL_MS)
    return () => clearTimeout(timer)
  }, [run, attempt, setRun, setError])
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure)
}
