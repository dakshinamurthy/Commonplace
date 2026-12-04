import { getDb } from '../notes/db'
import type { Pipeline } from './pipeline'

// A saved recipe, shown as a widget card (D3). Inputs are asked once and kept in this browser only
// (D5); the schedule is saved with it but runs only when the user presses Run (D4).
export interface Recipe {
  id: string
  pipeline: Pipeline
  inputs: Record<string, string>
  createdAt: string
  lastRun?: { at: string; outcome: 'done' | 'stopped' | 'failed'; result: string; found?: string[] }
}

export async function saveRecipe(pipeline: Pipeline, inputs: Record<string, string>): Promise<Recipe> {
  const recipe: Recipe = { id: crypto.randomUUID(), pipeline, inputs, createdAt: new Date().toISOString() }
  await (await getDb()).put('recipes', recipe)
  return recipe
}

export async function listRecipes(): Promise<Recipe[]> {
  const all = await (await getDb()).getAll('recipes')
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function recordRun(id: string, lastRun: NonNullable<Recipe['lastRun']>): Promise<void> {
  const db = await getDb()
  const recipe = await db.get('recipes', id)
  if (recipe) await db.put('recipes', { ...recipe, lastRun })
}

export async function deleteRecipe(id: string): Promise<void> {
  await (await getDb()).delete('recipes', id)
}

// The inputs the pipeline asks for that the user hasn't answered yet.
export function missingInputs(pipeline: Pipeline, inputs: Record<string, string>) {
  return pipeline.inputs.filter((input) => !inputs[input.name]?.trim())
}
