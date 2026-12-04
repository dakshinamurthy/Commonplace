import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { EditRejected, RECIPE_DELETED, updatePipeline } from '../../recipes/api'
import type { Step } from '../../recipes/pipeline'
import type { Recipe } from '../../recipes/recipe'
import { logFailure } from '../logFailure'
import { notifyRecipesChanged } from './useRecipes'

export type EditableField = 'verb' | 'does' | 'kind' | 'repeats' | 'passes'
export interface EditError {
  field?: EditableField // the field the helper refused, when it is one of the open pipe's
  message: string
}

const NEXT: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

// Editing a saved recipe's pipes in place (R-006, technical-design.md D-9): one pipe open at a time;
// Done saves the whole pipeline, which the helper checks and classifies. Focus returns to the pipe.
export function usePipeEditor(recipe: Recipe) {
  const [pipeline, setPipeline] = useState(recipe.pipeline)
  const [editing, setEditing] = useState<{ index: number; draft: Step }>() // the open pipe and its edit
  const [error, setError] = useState<EditError>()
  const [saving, setSaving] = useState(false)
  const { buttons, setFocusOn, walk } = usePipeFocus(pipeline.steps.length, editing?.index)

  useEffect(() => setPipeline(recipe.pipeline), [recipe.pipeline])

  const close = (index: number) => {
    setEditing(undefined)
    setError(undefined)
    setFocusOn(index)
  }
  const openPipe = (index: number) => {
    setEditing({ index, draft: pipeline.steps[index] as Step })
    setError(undefined)
    setFocusOn(undefined)
  }
  const submit = async () => {
    if (!editing) return
    const { index, draft } = editing
    if (JSON.stringify(draft) === JSON.stringify(pipeline.steps[index])) return close(index)
    setSaving(true)
    setError(undefined)
    try {
      const saved = await updatePipeline(recipe.id, { ...pipeline, steps: pipeline.steps.map((step, i) => (i === index ? draft : step)) })
      setPipeline(saved.pipeline)
      close(index)
      notifyRecipesChanged() // the rest of the card (Run, Ask) reads the saved pipeline
    } catch (failure) {
      setError(rejection(failure, index))
    } finally {
      setSaving(false)
    }
  }
  const change = (changes: Partial<Step>) => setEditing((current) => current && { ...current, draft: { ...current.draft, ...changes } })

  return { pipeline, open: editing?.index, draft: editing?.draft, error, saving, buttons, openPipe, close, walk, submit, change }
}

// The pipe buttons: arrows walk them (prototype F29), and focus returns to a pipe when its editor
// closes. `open` is in the effect so focus moves once the button is back on the page.
function usePipeFocus(count: number, open: number | undefined) {
  const [focusOn, setFocusOn] = useState<number>()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => {
    if (focusOn !== undefined) buttons.current[focusOn]?.focus()
  }, [focusOn, open])
  const walk = (event: KeyboardEvent, index: number) => {
    const step = NEXT[event.key]
    if (!step) return
    event.preventDefault()
    buttons.current[Math.min(Math.max(index + step, 0), count - 1)]?.focus()
  }
  return { buttons, setFocusOn, walk }
}

// What the open editor shows for a failed save. A refused field of this pipe is marked; a recipe
// deleted elsewhere also reloads the list, so its card goes (UF-009).
function rejection(failure: unknown, open: number): EditError {
  logFailure('Could not save the recipe edit.', failure)
  if (failure instanceof EditRejected) {
    const [, index, field] = failure.field.match(/^steps\.(\d+)\.(verb|does|kind|repeats|passes)$/) ?? []
    return Number(index) === open ? { field: field as EditableField, message: failure.message } : { message: failure.message }
  }
  const message = failure instanceof Error ? failure.message : String(failure)
  if (message === RECIPE_DELETED) notifyRecipesChanged()
  return { message }
}
