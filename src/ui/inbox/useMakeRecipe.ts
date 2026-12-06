import { useState } from 'react'
import { type Draft, keepDraft, type NoteEdits } from '../../notes'
import { HELPER_MISSING, makePipeline, NOT_A_RECIPE, saveRecipe, type Source } from '../../recipes/api'
import type { Pipeline } from '../../recipes/pipeline'
import { logFailure } from '../logFailure'
import { notifyRecipesChanged } from '../recipes/useRecipes'
import { routeHash } from '../routes'
import { reindexNote } from '../notes/noteSearch'
import { notifyDraftsChanged } from './useDrafts'

// Make a recipe's alerts (technical-design.md D-14, spec R-003). The draft stays as it is.
export const NO_STEPS = 'Claude found no steps to make a recipe from. You can edit the text and try again.'
export const MAKE_FAILED = "Couldn't make a recipe: Claude Code didn't answer. Try again."
// F-14: the draft went away while the user reviewed; the recipe is made, so say that.
export const RECIPE_SAVED = 'The recipe was saved.'

type Failed = { ok: false; message: string }
type Made = { ok: true; pipeline: Pipeline } | Failed

// Only the draft's Text, as edited, is sent; never its image (R-003, TC-SEC-AI-09).
export function makeRecipeFromText(text: string): Promise<Made> {
  return makeRecipeFrom({ text })
}

// A prompt set sends only its prompts and title (R-005, D-21); the helper builds one pipe per prompt.
export function makeRecipeFromPrompts(prompts: string[], title: string): Promise<Made> {
  return makeRecipeFrom({ prompts, title })
}

async function makeRecipeFrom(source: Source): Promise<Made> {
  try {
    return { ok: true, pipeline: await makePipeline(source) }
  } catch (failure) {
    return { ok: false, message: makeFailureMessage(failure) }
  }
}

function makeFailureMessage(failure: unknown): string {
  const message = failure instanceof Error ? failure.message : ''
  if (message === NOT_A_RECIPE) return NO_STEPS
  if (message === HELPER_MISSING) return HELPER_MISSING
  logFailure('Could not make a recipe from the draft.', failure)
  return MAKE_FAILED
}

// The recipe is made first and the draft kept after, so a failed save leaves the draft untouched (D-14).
// A prompt set's draft is kept as prompts (R-005).
export async function saveRecipeAndKeep(draft: { id: string; asPrompts: boolean }, edits: NoteEdits, pipeline: Pipeline, inputs: Record<string, string>): Promise<{ ok: true; noteId: string } | Failed> {
  try {
    await saveRecipe(pipeline, inputs)
  } catch (failure) {
    logFailure('Could not save the recipe.', failure)
    return { ok: false, message: failure instanceof Error ? failure.message : String(failure) }
  }
  const kept = await keepDraft(draft.id, edits, draft.asPrompts)
  if (kept.ok) return kept
  if (kept.reason === 'missing') return { ok: false, message: RECIPE_SAVED }
  return { ok: false, message: 'message' in kept ? kept.message : 'The recipe was saved, but the note is full: free some space and keep it again.' }
}

// D-22: Make a recipe → New recipe's Review step → Save makes the recipe and keeps the draft →
// Recipes. Cancel closes Review and leaves the draft as it was.
export function useMakeRecipe(draft: Draft, edits: () => NoteEdits) {
  const [pipeline, setPipeline] = useState<Pipeline>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const isPromptSet = draft.classification === 'prompt-set'

  async function make(): Promise<void> {
    setBusy(true)
    setError(undefined)
    const made = isPromptSet ? await makeRecipeFromPrompts(draft.prompts ?? [], edits().title) : await makeRecipeFromText(edits().text)
    setBusy(false)
    if (made.ok) setPipeline(made.pipeline)
    else setError(made.message)
  }

  async function save(inputs: Record<string, string>): Promise<void> {
    if (!pipeline) return
    setError(undefined)
    const result = await saveRecipeAndKeep({ id: draft.id, asPrompts: isPromptSet }, edits(), pipeline, inputs)
    if (!result.ok) setError(result.message)
    // An unsaved recipe keeps Review open so Save can be pressed again.
    if (!result.ok && result.message !== RECIPE_SAVED) return
    if (result.ok) void reindexNote(result.noteId)
    notifyRecipesChanged()
    setPipeline(undefined)
    notifyDraftsChanged()
    window.location.hash = routeHash({ screen: 'recipes' })
  }

  return { pipeline, busy, error, make, save, cancel: () => setPipeline(undefined) }
}
