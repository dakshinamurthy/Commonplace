import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type Pipeline, parsePipeline } from '../../src/recipes/pipeline.ts'
import type { LastRun, Recipe } from '../../src/recipes/recipe.ts'
import { parseSchedule, type Schedule } from '../../src/recipes/schedule.ts'
import type { RunView } from '../../src/recipes/run.ts'
import type { RunFiles } from './prompts.ts'

// Recipes live on this computer's disk, under ~/.commonplace (the user, 2026-12-04: browser storage
// was too limiting). Notes stay in the browser. Layout:
//   recipes/<id>.json             a saved recipe
//   runs/<recipe id>/<run id>.json each run, with every step's output, written as it goes
//   documents/<key>.<ext> (+.json) a document a recipe asked for, such as the resume
// Files are readable by this user only; the folder sits outside the code, so git never sees it.
const PRIVATE_FILE = { mode: 0o600 }
const PRIVATE_DIR = { recursive: true, mode: 0o700 }
// Recipe ids are file names and launchd labels, so nothing else is accepted (D-22).
export const UUID = /^[0-9a-f-]{36}$/
const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/markdown': 'md' }

export interface SavedDocument {
  fileName: string
  type: string
  savedAt: string
}

export interface RunRecord extends RunView {
  recipeId: string
  at: string
}

export class RecipeStore {
  constructor(private home: string) {}

  // Delete all data (D-24) reaches the disk too: every recipe, run and document goes.
  async deleteAll(): Promise<void> {
    await rm(this.home, { recursive: true, force: true })
  }

  // Removes one recipe and its runs. False when there was no such recipe.
  async deleteRecipe(id: string): Promise<boolean> {
    if (!(await this.getRecipe(id))) return false
    await rm(join(this.home, 'runs', id), { recursive: true, force: true })
    await rm(join(this.home, 'recipes', `${id}.json`), { force: true })
    return true
  }

  async listRecipes(): Promise<Recipe[]> {
    const names = await list(join(this.home, 'recipes'))
    const recipes = await Promise.all(names.filter((n) => n.endsWith('.json')).map((n) => this.getRecipe(n.slice(0, -5))))
    return recipes.filter((r): r is Recipe => r !== undefined).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async getRecipe(id: string): Promise<Recipe | undefined> {
    if (!UUID.test(id)) return undefined
    const saved = await readJson(join(this.home, 'recipes', `${id}.json`))
    const pipeline = parsePipeline(saved?.pipeline)
    if (!saved || !pipeline) return undefined
    const schedule = parseSchedule(saved.schedule)
    const recipe: Recipe = { id, pipeline, inputs: saved.inputs as Record<string, string>, createdAt: String(saved.createdAt), ...(schedule && { schedule }) }
    const lastRun = await this.lastRun(id)
    return lastRun ? { ...recipe, lastRun } : recipe
  }

  async saveRecipe(pipeline: Pipeline, inputs: Record<string, string>): Promise<Recipe> {
    const recipe: Recipe = { id: randomUUID(), pipeline, inputs, createdAt: new Date().toISOString() }
    await this.write(['recipes'], `${recipe.id}.json`, JSON.stringify(recipe, null, 2))
    return recipe
  }

  // Replaces the pipeline after an edit (D-9), keeping inputs, schedule and runs. The caller has
  // checked and classified it. undefined when there is no such recipe.
  async updatePipeline(id: string, pipeline: Pipeline): Promise<Recipe | undefined> {
    return this.rewrite(id, { pipeline })
  }

  // Records the schedule the user turned on, or removes it (undefined). The caller has already
  // installed or removed the launchd job. undefined when there is no such recipe.
  async setSchedule(id: string, schedule: Schedule | undefined): Promise<Recipe | undefined> {
    return this.rewrite(id, { schedule }) // undefined drops the key
  }

  private async rewrite(id: string, changes: Record<string, unknown>): Promise<Recipe | undefined> {
    if (!UUID.test(id)) return undefined
    const saved = await readJson(join(this.home, 'recipes', `${id}.json`))
    if (!saved) return undefined
    await this.write(['recipes'], `${id}.json`, JSON.stringify({ ...saved, ...changes }, null, 2))
    return this.getRecipe(id)
  }

  async saveRun(run: RunRecord): Promise<void> {
    await this.write(['runs', run.recipeId], `${run.id}.json`, JSON.stringify(run, null, 2))
  }

  async findDocument(name: string): Promise<SavedDocument | undefined> {
    const saved = await readJson(join(this.home, 'documents', `${documentKey(name)}.json`))
    return saved ? { fileName: String(saved.fileName), type: String(saved.type), savedAt: String(saved.savedAt) } : undefined
  }

  async saveDocument(name: string, fileName: string, type: string, data: Buffer): Promise<SavedDocument> {
    const key = documentKey(name)
    const saved = { fileName: fileName.slice(0, 200), type, savedAt: new Date().toISOString() }
    await this.write(['documents'], `${key}.${EXTENSION[type] ?? 'bin'}`, data)
    await this.write(['documents'], `${key}.json`, JSON.stringify(saved, null, 2))
    return saved
  }

  // The documents a run of this pipeline needs, by input name; a missing one is left out and the
  // step says what it still needs. Read opens the documents folder only.
  async runFiles(pipeline: Pipeline): Promise<RunFiles | undefined> {
    const folder = join(this.home, 'documents')
    const paths: Record<string, string> = {}
    for (const input of pipeline.inputs.filter((i) => i.kind === 'file')) {
      const saved = await this.findDocument(input.name)
      if (saved) paths[input.name] = join(folder, `${documentKey(input.name)}.${EXTENSION[saved.type] ?? 'bin'}`)
    }
    return Object.keys(paths).length > 0 ? { folder, paths } : undefined
  }

  // The newest run that finished; one cut short by a server restart is left out.
  private async lastRun(recipeId: string): Promise<LastRun | undefined> {
    const folder = join(this.home, 'runs', recipeId)
    const runs = await Promise.all((await list(folder)).map((name) => readJson(join(folder, name))))
    const finished = runs.filter((r) => r && ['done', 'stopped', 'failed'].includes(String(r.status))) as unknown as RunRecord[]
    const last = finished.sort((a, b) => b.at.localeCompare(a.at))[0]
    if (!last) return undefined
    return { at: last.at, outcome: last.status as LastRun['outcome'], result: last.found.at(-1) ?? '', found: last.found }
  }

  private async write(folders: string[], name: string, content: string | Buffer): Promise<void> {
    const folder = join(this.home, ...folders)
    await mkdir(folder, PRIVATE_DIR)
    await writeFile(join(folder, name), content, PRIVATE_FILE)
  }
}

// "Resume" and "resume" are the same document; anything but letters, digits and dashes is dropped,
// so a name from Claude Code can never point outside the documents folder.
export function documentKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'document'
}

async function list(folder: string): Promise<string[]> {
  try {
    return await readdir(folder)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}
