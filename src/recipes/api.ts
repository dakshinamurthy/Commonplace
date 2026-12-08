import { fetchLocal } from '../net/fetchLocal'
import { fieldMessage, type Pipeline, parsePipeline } from './pipeline'
import type { Recipe } from './recipe'
import type { Schedule } from './schedule'
import { type RunView, parseRunView } from './run'

// Calls to the local helper (server/recipes). It exists only where Commonplace runs on this
// machine; anywhere else (a static host, the demo) every call fails with HELPER_MISSING.
export const HELPER_MISSING = 'Recipes need Commonplace running on this computer, with Claude Code installed.'

// D-11: Claude Code found no steps toward an outcome in what the user wrote.
export const NOT_A_RECIPE = "Couldn't make a recipe from this. Write the steps you want done."

// A prompt set's prompts are built into `prompt` pipes on the helper, with no Claude call (D-21).
export type Source = { text: string } | { image: string } | { prompts: string[]; title: string }

export async function makePipeline(source: Source): Promise<Pipeline> {
  const pipeline = parsePipeline(await call('/api/recipes/pipeline', source))
  if (!pipeline) throw new Error('Claude Code answered in the wrong shape.')
  return pipeline
}

// Recipes and documents live on disk under ~/.commonplace; the helper reads and writes them.
export async function listRecipes(): Promise<Recipe[]> {
  const value = await call('/api/recipes/saved')
  if (!Array.isArray(value)) throw new Error('The recipe helper answered in the wrong shape.')
  return value.flatMap((recipe) => (isRecipe(recipe) ? [recipe] : []))
}

export async function saveRecipe(pipeline: Pipeline, inputs: Record<string, string>): Promise<Recipe> {
  const recipe = await call('/api/recipes/saved', { pipeline, inputs })
  if (!isRecipe(recipe)) throw new Error('The recipe helper answered in the wrong shape.')
  return recipe
}

// An edit refused by the helper (UF-009): `field` is the one it named, such as "steps.2.does".
export class EditRejected extends Error {
  readonly field: string

  constructor(field: string, message: string) {
    super(message)
    this.field = field
  }
}

// One edit saves the whole pipeline (D-9); the helper checks and classifies it and answers the recipe.
export async function updatePipeline(recipeId: string, pipeline: Pipeline): Promise<Recipe> {
  const response = await fetchJson(`/api/recipes/saved/${recipeId}`, { pipeline }, 'PUT')
  if (response.status === 400) {
    const { field } = (await response.json().catch(() => ({}))) as { field?: unknown }
    const named = typeof field === 'string' ? field : 'pipeline'
    throw new EditRejected(named, fieldMessage(pipeline, named))
  }
  return recipeAnswer(response, "Couldn't save the change.")
}

// Turn on (D-16): the helper writes and loads the recipe's launchd job, then saves the schedule.
export async function setSchedule(recipeId: string, schedule: Schedule): Promise<Recipe> {
  const response = await fetchJson(`/api/recipes/saved/${recipeId}/schedule`, schedule, 'PUT')
  if (response.status === 400) throw new Error('Pick at least one day and a time.')
  return recipeAnswer(response, "Couldn't turn on the schedule.")
}

// Turn off: the helper unloads and removes the job.
export async function clearSchedule(recipeId: string): Promise<Recipe> {
  return recipeAnswer(await fetchJson(`/api/recipes/saved/${recipeId}/schedule`, {}, 'DELETE'), "Couldn't turn off the schedule.")
}

// Delete on a card (UF-007): the helper removes its launchd job, then the recipe and its runs. A
// recipe already gone (the helper's own 404) counts as deleted.
export async function deleteRecipe(recipeId: string): Promise<void> {
  const response = await fetchJson(`/api/recipes/saved/${recipeId}`, {}, 'DELETE')
  if (response.status === 404 && response.headers.get('Content-Type')?.includes('json')) return
  if (response.status >= 500) throw new Error("Couldn't delete the recipe.")
  await answered(response)
}

export const RECIPE_DELETED = 'This recipe was deleted.'

// A changed recipe, or the message the card shows (technical-design.md, API contracts): the helper's
// own 404 is a recipe deleted elsewhere; 5xx is launchd or the helper failing.
async function recipeAnswer(response: Response, failed: string): Promise<Recipe> {
  if (response.status === 404 && response.headers.get('Content-Type')?.includes('json')) throw new Error(RECIPE_DELETED)
  if (response.status >= 500) throw new Error(failed)
  const recipe = await answered(response)
  if (!isRecipe(recipe)) throw new Error('The recipe helper answered in the wrong shape.')
  return recipe
}

export interface SavedDocument {
  fileName: string
  savedAt: string
}

// undefined when no document of this name has been saved yet.
export async function findDocument(name: string): Promise<SavedDocument | undefined> {
  const response = await fetchLocal(`/api/recipes/documents/${encodeURIComponent(name)}`)
  if (response.status === 404 && response.headers.get('Content-Type')?.includes('json')) return undefined
  return readSavedDocument(await answered(response))
}

export async function saveDocument(name: string, fileName: string, data: string): Promise<SavedDocument> {
  return readSavedDocument(await call(`/api/recipes/documents/${encodeURIComponent(name)}`, { fileName, data }, 'PUT'))
}

// Removes ~/.commonplace (Delete all data). Where there is no helper (a static host, the demo)
// nothing is on disk, so there is nothing to remove.
export async function deleteAllRecipes(): Promise<void> {
  try {
    await call('/api/recipes/saved', {}, 'DELETE')
  } catch (failure) {
    if (!(failure instanceof Error && failure.message === HELPER_MISSING)) throw failure
  }
}

// The helper reads the recipe and its documents from disk, so only the id is sent.
export const RUN_ALREADY_GOING = 'This recipe is already running.'

export async function startRun(recipeId: string): Promise<RunView> {
  const response = await fetchJson('/api/recipes/runs', { recipeId })
  if (response.status === 409) throw new Error(RUN_ALREADY_GOING) // one run per recipe (D-7, R-9)
  return run(await answered(response))
}

// The helper's own 404: the run is gone (its recipe deleted, or all data), so polling it stops (review D-4).
export const RUN_GONE = 'This run is gone.'

export async function getRun(id: string): Promise<RunView> {
  const response = await fetchJson(`/api/recipes/runs/${id}`)
  if (response.status === 404 && response.headers.get('Content-Type')?.includes('json')) throw new Error(RUN_GONE)
  return run(await answered(response))
}

// UF-011: another tab, or the 24 h limit, got there first.
export const RUN_NOT_WAITING = 'This run is no longer waiting.'

export async function answerRun(id: string, allow: boolean): Promise<void> {
  const response = await fetchJson(`/api/recipes/runs/${id}/answer`, { allow })
  if (response.status === 409) throw new Error(RUN_NOT_WAITING)
  await answered(response)
}

// The runs waiting for a yes, for the Recipes tab's count (D-13).
export async function waitingRuns(): Promise<RunView[]> {
  const value = await call('/api/recipes/runs?status=waiting', undefined, 'GET')
  return Array.isArray(value) ? value.map(run) : []
}

function run(value: unknown): RunView {
  const view = parseRunView(value)
  if (!view) throw new Error('The run answered in the wrong shape.')
  return view
}

// Only the parts the cards use are checked; the helper already parsed the pipeline from disk.
function isRecipe(value: unknown): value is Recipe {
  if (typeof value !== 'object' || value === null) return false
  const { id, pipeline, inputs } = value as Record<string, unknown>
  return typeof id === 'string' && parsePipeline(pipeline) !== undefined && typeof inputs === 'object' && inputs !== null
}

function readSavedDocument(value: unknown): SavedDocument {
  const { fileName, savedAt } = (value ?? {}) as Record<string, unknown>
  if (typeof fileName !== 'string' || typeof savedAt !== 'string') throw new Error('The recipe helper answered in the wrong shape.')
  return { fileName, savedAt }
}

async function call(path: string, body?: object, method = 'POST'): Promise<unknown> {
  return answered(await fetchJson(path, body, method))
}

function fetchJson(path: string, body?: object, method = 'POST'): Promise<Response> {
  const init = body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}
  return fetchLocal(path, init)
}

// A 404 that isn't the helper's own JSON means there's no helper (a static host, the demo).
async function answered(response: Response): Promise<unknown> {
  if (response.status === 404 && !response.headers.get('Content-Type')?.includes('json')) throw new Error(HELPER_MISSING)
  if (response.status === 422 && (await response.json().catch(() => ({}))).error === 'not-a-recipe') throw new Error(NOT_A_RECIPE)
  if (!response.ok) throw new Error(`The recipe helper answered ${response.status}.`)
  return response.json()
}
