import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { EditRejected, RECIPE_DELETED, updatePipeline } from '../../recipes/api'
import type { Pipeline, Step } from '../../recipes/pipeline'
import { insertStep, isEmptyStep, moveStep, type PipelineEdit, removeStep } from '../../recipes/pipelineEdits'
import type { Recipe } from '../../recipes/recipe'
import { logFailure } from '../logFailure'
import { notifyRecipesChanged } from './useRecipes'

export type EditableField = 'verb' | 'does' | 'kind' | 'repeats' | 'passes'
export interface EditError {
  field?: EditableField // the field the helper refused, when it is one of the open pipe's
  message: string
}
// The open pipe and its edit. A new pipe (+) is in no saved pipeline until it is filled and Done.
export interface Editing {
  index: number
  draft: Step
  isNew: boolean
}
// The pipeline before the last Remove, for one-level Undo; gone at the next saved change.
export interface Removed {
  pipeline: Pipeline
  verb: string
  index: number
}
type Save = (edit: PipelineEdit, keepOpen?: boolean) => Promise<boolean>

const WALK: Record<string, -1 | 1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

// Editing a saved recipe's pipes in place (R-006, R-007, technical-design.md D-9): one pipe open at
// a time; every change saves the whole pipeline, which the helper checks and classifies.
export function usePipeEditor(recipe: Recipe) {
  const [pipeline, setPipeline] = useState(recipe.pipeline)
  const [editing, setEditing] = useState<Editing>()
  const [error, setError] = useState<EditError>()
  const [saving, setSaving] = useState(false)
  const [removed, setRemoved] = useState<Removed>()
  const focus = usePipeFocus()
  useEffect(() => setPipeline(recipe.pipeline), [recipe.pipeline])

  const close = (index: number) => {
    setEditing(undefined)
    setError(undefined)
    focus.focusPipe(index)
  }
  // Saves the edit's pipeline; the pipe at `edit.index` then takes focus, or stays open in the editor.
  const save: Save = async (edit, keepOpen = false) => {
    setSaving(true)
    setError(undefined)
    try {
      setPipeline((await updatePipeline(recipe.id, edit.pipeline)).pipeline)
      setRemoved(undefined)
      if (keepOpen) setEditing((current) => current && { ...current, index: edit.index })
      else close(edit.index)
      notifyRecipesChanged() // the rest of the card (Run, Ask) reads the saved pipeline
      return true
    } catch (failure) {
      setError(rejection(failure, edit.index))
      return false
    } finally {
      setSaving(false)
    }
  }
  const context = { pipeline, editing, setEditing, setError, close, save }
  const order = orderActions({ ...context, focus, setRemoved })
  const steps = editing?.isNew ? withNew(pipeline, editing).steps : pipeline.steps
  return { pipeline: { ...pipeline, steps }, editing, error, saving, removed, buttons: focus.buttons, ...editActions(context), ...order }
}

interface Context {
  pipeline: Pipeline
  editing: Editing | undefined
  setEditing: (update: Editing | undefined | ((current: Editing | undefined) => Editing | undefined)) => void
  setError: (error: EditError | undefined) => void
  close: (index: number) => void
  save: Save
}

// Opening, changing, saving and closing one pipe (prototype F26).
function editActions({ pipeline, editing, setEditing, setError, close, save }: Context) {
  const openAt = (index: number, draft: Step, isNew: boolean) => {
    setEditing({ index, draft, isNew })
    setError(undefined)
  }
  const cancel = () => editing && close(editing.isNew ? Math.max(editing.index - 1, 0) : editing.index)
  const submit = async () => {
    if (!editing) return
    const { index, draft, isNew } = editing
    if (isNew && isEmptyStep(draft)) return cancel() // an empty new pipe is dropped, never saved
    if (!isNew && JSON.stringify(draft) === JSON.stringify(pipeline.steps[index])) return close(index)
    const base = isNew ? withNew(pipeline, editing) : pipeline
    await save({ pipeline: { ...base, steps: base.steps.map((step, i) => (i === index ? draft : step)) }, index })
  }
  return {
    open: (index: number) => openAt(index, pipeline.steps[index] as Step, false),
    insertAfter: (index: number) => openAt(index + 1, withNew(pipeline, { index: index + 1 }).steps[index + 1] as Step, true),
    change: (changes: Partial<Step>) => setEditing((current) => current && { ...current, draft: { ...current.draft, ...changes } }),
    cancel,
    submit,
  }
}

// Moving and removing pipes, Undo, and the pipe buttons' keys (prototype F27, F29).
function orderActions(context: Context & { focus: ReturnType<typeof usePipeFocus>; setRemoved: (removed: Removed) => void }) {
  const { pipeline, editing, setEditing, save, focus, setRemoved } = context
  const move = (index: number, by: -1 | 1) => {
    const edit = moveStep(pipeline, index, by)
    if (edit) void save(edit, editing !== undefined)
  }
  const remove = async (index: number) => {
    const edit = removeStep(pipeline, index)
    if (!edit) return
    setEditing(undefined)
    const verb = pipeline.steps[index]?.verb ?? ''
    if (await save({ pipeline: edit.pipeline, index: Math.min(index, edit.pipeline.steps.length - 1) })) setRemoved({ pipeline, verb, index })
  }
  // Arrows walk; Alt+arrows move the pipe; Delete removes it.
  const keys = (event: KeyboardEvent, index: number) => {
    const by = WALK[event.key]
    if (event.key === 'Delete' || event.key === 'Backspace') void remove(index)
    else if (by && event.altKey) move(index, by)
    else if (by) focus.walk(index, by, pipeline.steps.length)
    else return
    event.preventDefault()
  }
  const undo = (removed: Removed) => void save({ pipeline: removed.pipeline, index: removed.index })
  return { move, remove, keys, undo }
}

function withNew(pipeline: Pipeline, { index }: Pick<Editing, 'index'>): Pipeline {
  return insertStep(pipeline, index - 1)?.pipeline ?? pipeline
}

// Focus moves to a pipe button when its editor closes or a change saves. A fresh target each time,
// so focusing the same place again still runs, once the button is back on the page.
function usePipeFocus() {
  const [target, setTarget] = useState<{ index: number }>()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => {
    if (target) buttons.current[target.index]?.focus()
  }, [target])
  const focusPipe = (index: number) => setTarget({ index })
  const walk = (index: number, by: -1 | 1, count: number) => buttons.current[Math.min(Math.max(index + by, 0), count - 1)]?.focus()
  return { buttons, focusPipe, walk }
}

// What the editor shows for a failed save. A refused field of the open pipe is marked; a recipe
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
