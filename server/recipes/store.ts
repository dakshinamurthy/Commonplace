import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { type Pipeline, parsePipeline } from '../../src/recipes/pipeline.ts'
import type { LastRun, Recipe } from '../../src/recipes/recipe.ts'
import { parseSchedule, type Schedule } from '../../src/recipes/schedule.ts'
import type { RunFiles } from './prompts.ts'
import { type RunRecord, readRunRecord, runView } from './runRecord.ts'

// Recipes live on this computer's disk, under ~/.commonplace (the user, 2026-12-04: browser storage
// was too limiting). Notes stay in the browser. Layout:
//   recipes/<id>.json             a saved recipe
//   runs/<recipe id>/<run id>.json each run, with every step's output, written as it goes
//   documents/<key>.<ext> (+.json) a document a recipe asked for, such as the resume
// Files are readable by this user only; the folder sits outside the code, so git never sees it.
const PRIVATE_FILE = { mode: 0o600 }
const PRIVATE_DIR = { recursive: true, mode: 0o700 }
// Recipe and run ids are file names and launchd labels, so nothing but a lowercase UUID is
// accepted (D-22). One pattern, used by every route and job file that names an id (review R-11).
export const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const UUID = new RegExp(`^${UUID_PATTERN}$`)
// Finished runs kept per recipe; older ones are removed as each run ends, so lists and polls read a
// bounded number of files (review R-17). Runs still going or waiting are never removed.
const KEEP_RUNS = 20
const ENDED = ['done', 'stopped', 'failed']
const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/markdown': 'md' }

export interface SavedDocument {
  fileName: string
  type: string
  savedAt: string
}

export class RecipeStore {
  // `now` is injected so the 24 h and 2 h run limits can be tested (D-3, D-19).
  private home: string
  private now: () => Date
  // Rewrites of one recipe go one after another, so an edit and a schedule change sent together
  // can't each read the old file and lose the other's change (re-review RR-3).
  private rewriting = new Map<string, Promise<unknown>>()

  constructor(home: string, now: () => Date = () => new Date()) {
    this.home = home
    this.now = now
  }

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
    const runs = await this.recipeRuns(id)
    const lastRun = lastOf(runs)
    const active = runs.find((run) => run.status === 'running' || run.status === 'waiting')
    return { ...recipe, ...(lastRun && { lastRun }), ...(active && { activeRun: runView(active) }) }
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

  private rewrite(id: string, changes: Record<string, unknown>): Promise<Recipe | undefined> {
    const previous = this.rewriting.get(id) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(() => this.rewriteNow(id, changes))
    this.rewriting.set(id, next)
    // The last rewrite in line removes its entry, so the map holds only recipes being written.
    void next.finally(() => this.rewriting.get(id) === next && this.rewriting.delete(id)).catch(() => undefined)
    return next
  }

  private async rewriteNow(id: string, changes: Record<string, unknown>): Promise<Recipe | undefined> {
    if (!UUID.test(id)) return undefined
    const saved = await readJson(join(this.home, 'recipes', `${id}.json`))
    if (!saved) return undefined
    await this.write(['recipes'], `${id}.json`, JSON.stringify({ ...saved, ...changes }, null, 2))
    return this.getRecipe(id)
  }

  async saveRun(run: RunRecord): Promise<void> {
    await this.write(['runs', run.recipeId], `${run.id}.json`, JSON.stringify(run, null, 2))
    if (ENDED.includes(run.status)) await this.pruneRuns(run)
  }

  // Oldest by when they last changed, never the run just saved: a long run that ends after newer
  // ones is kept (review D-7). Pruning is upkeep, so a failure is logged and the save still stands.
  private async pruneRuns(saved: RunRecord): Promise<void> {
    try {
      const ended = (await this.recipeRuns(saved.recipeId)).filter((run) => ENDED.includes(run.status) && run.id !== saved.id)
      ended.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      for (const old of ended.slice(KEEP_RUNS - 1)) await rm(join(this.home, 'runs', saved.recipeId, `${old.id}.json`), { force: true })
    } catch (error) {
      console.error('Could not prune old recipe runs.', error instanceof Error ? error.name : '')
    }
  }

  // One run, as it stands now (runRecord.ts settles the 24 h and 2 h limits on every read).
  async getRun(id: string): Promise<RunRecord | undefined> {
    if (!UUID.test(id)) return undefined
    for (const recipeId of await list(join(this.home, 'runs'))) {
      const saved = await readJson(join(this.home, 'runs', recipeId, `${id}.json`))
      if (saved) return readRunRecord(saved, this.now())
    }
    return undefined
  }

  // Every recipe's runs, newest first.
  async listRuns(): Promise<RunRecord[]> {
    const recipeIds = await list(join(this.home, 'runs'))
    return (await Promise.all(recipeIds.map((id) => this.recipeRuns(id)))).flat().sort((a, b) => b.at.localeCompare(a.at))
  }

  private async recipeRuns(recipeId: string): Promise<RunRecord[]> {
    const folder = join(this.home, 'runs', recipeId)
    const names = (await list(folder)).filter((name) => name.endsWith('.json'))
    const saved = await Promise.all(names.map((name) => readJson(join(folder, name))))
    const runs = saved.map((run) => run && readRunRecord(run, this.now())).filter((run): run is RunRecord => run !== undefined)
    return runs.sort((a, b) => b.at.localeCompare(a.at))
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
  // step says what it still needs. Read opens these files only (review R-13).
  async runFiles(pipeline: Pipeline): Promise<RunFiles | undefined> {
    const folder = join(this.home, 'documents')
    const paths: Record<string, string> = {}
    for (const input of pipeline.inputs.filter((i) => i.kind === 'file')) {
      const saved = await this.findDocument(input.name)
      if (saved) paths[input.name] = join(folder, `${documentKey(input.name)}.${EXTENSION[saved.type] ?? 'bin'}`)
    }
    if (Object.keys(paths).length === 0) return undefined
    // Read's rule names this folder, so give its real path: /var/folders is /private/var underneath (R-2).
    const real = await realpath(folder)
    return { paths: Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, join(real, basename(path))])) }
  }

  private async write(folders: string[], name: string, content: string | Buffer): Promise<void> {
    const folder = join(this.home, ...folders)
    await mkdir(folder, PRIVATE_DIR)
    // Whole or not at all: the app reads run files while a scheduled run writes them (review R-4).
    const temp = join(folder, `.${name}.${randomUUID()}.tmp`)
    try {
      await writeFile(temp, content, PRIVATE_FILE)
      await rename(temp, join(folder, name))
    } catch (error) {
      // A failed write leaves no stray temp file behind (RR-3); the failure itself still surfaces.
      await rm(temp, { force: true })
      throw error
    }
  }
}

// The newest run that ended, as the card shows it.
function lastOf(runs: RunRecord[]): LastRun | undefined {
  const last = runs.find((run) => ENDED.includes(run.status))
  if (!last) return undefined
  const lastRun: LastRun = { at: last.at, outcome: last.status as LastRun['outcome'], result: last.found.at(-1) ?? '', found: last.found }
  return last.reason ? { ...lastRun, reason: last.reason } : lastRun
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
    // A damaged file (cut short, edited by hand) is skipped with a log line, so one bad file can't
    // fail every list and poll (review R-4). Only its name is logged, never its content (F-9).
    if (error instanceof SyntaxError) {
      console.error('Skipped a damaged recipe file.', basename(path))
      return undefined
    }
    throw error
  }
}
