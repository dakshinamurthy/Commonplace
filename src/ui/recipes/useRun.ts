import { useEffect, useState } from 'react'
import { answerRun, getRun, startRun } from '../../recipes/api'
import { documentsFor } from '../../recipes/documents'
import { type Recipe, recordRun } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'
import { notifyRecipesChanged } from './useRecipes'

const POLL_MS = 1000

// One run of a recipe from its widget: start it, poll the helper while it works, answer a step that
// asks, and keep the outcome on the recipe once the run ends.
export function useRun(recipe: Recipe) {
  const [run, setRun] = useState<RunView>()
  const [error, setError] = useState<string>()
  const active = run?.status === 'running' || run?.status === 'waiting'

  useEffect(() => {
    if (run?.status !== 'running') return
    const timer = setTimeout(() => void getRun(run.id).then(setRun, fail), POLL_MS)
    return () => clearTimeout(timer)
  }, [run])

  useEffect(() => {
    if (!run || run.status === 'running' || run.status === 'waiting') return
    const result = run.found.at(-1) ?? ''
    void recordRun(recipe.id, { at: new Date().toISOString(), outcome: run.status, result, found: run.found }).then(notifyRecipesChanged, fail)
  }, [run, recipe.id])

  function fail(failure: unknown) {
    setError(failure instanceof Error ? failure.message : String(failure))
    setRun(undefined)
  }

  const start = () => {
    setError(undefined)
    documentsFor(recipe.pipeline)
      .then((files) => startRun(recipe.pipeline, recipe.inputs, files))
      .then(setRun, fail)
  }
  const answer = (allow: boolean) => {
    if (!run) return
    answerRun(run.id, allow).then(() => setRun({ ...run, status: 'running' }), fail)
  }
  return { run, active, error, start, answer }
}
