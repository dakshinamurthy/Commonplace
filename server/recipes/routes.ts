import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyKinds } from '../../src/recipes/classify.ts'
import { parsePipeline, pipelineProblem } from '../../src/recipes/pipeline.ts'
import { promptPipeline } from '../../src/recipes/promptPipeline.ts'
import { parseSchedule } from '../../src/recipes/schedule.ts'
import { type Claude, readAnswer } from './claude.ts'
import { type Launchd, LaunchdError } from './launchd.ts'
import { pipelineArgs } from './prompts.ts'
import type { Runs } from './runs.ts'
import { type RecipeStore, UUID_PATTERN } from './store.ts'

const MAX_BODY = 8 * 1024 * 1024 // a phone screenshot as base64, with room to spare
const IMAGE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/
// Documents a recipe may take (D5): what Claude Code's Read tool can open.
const DOCUMENT = /^data:(application\/pdf|text\/plain|text\/markdown);base64,([A-Za-z0-9+/=]+)$/
const PDF_START = Buffer.from('%PDF-')
const RECIPE_PATH = new RegExp(`^/saved/(${UUID_PATTERN})(/schedule)?$`)
const RUN_PATH = new RegExp(`^/runs/(${UUID_PATTERN})(/answer)?$`)

// The /api/recipes routes, behind recipesPlugin's same-origin check (technical-design.md D-21).
// Each answers a status and a JSON body; the plugin sends it.
export type Answer = [number, object]
export type Helper = { claude: Claude; runs: Runs; store: RecipeStore; launchd: Launchd }

export async function route(req: IncomingMessage, path: string, helper: Helper): Promise<Answer> {
  const { claude, runs, store } = helper
  if (req.method === 'POST' && path === '/pipeline') return makePipeline(await readJson(req), claude)
  if (path === '/saved') return savedRoute(req, helper)
  if (path.startsWith('/saved/')) return recipeRoute(req, path, helper)
  if (path.startsWith('/documents/')) return documentRoute(req, path.slice('/documents/'.length), store)
  if (req.method === 'POST' && path === '/runs') return startRun(await readJson(req), runs, store)
  if (req.method === 'GET' && path === '/runs') return waitingRuns(req, runs)
  return runRoute(req, path, runs)
}

async function savedRoute(req: IncomingMessage, { store, launchd }: Helper): Promise<Answer> {
  if (req.method === 'GET') return [200, await store.listRecipes()]
  if (req.method === 'DELETE') {
    // Jobs first (D-14): a job left behind would run a recipe whose files are gone.
    if (!(await jobsChanged(() => launchd.removeAll()))) return [500, { error: 'launchd' }]
    await store.deleteAll()
    return [200, {}]
  }
  if (req.method !== 'POST') return [405, { error: 'method' }]
  const body = await readJson(req)
  const pipeline = parsePipeline(body.pipeline)
  return pipeline ? [201, await store.saveRecipe(classifyKinds(pipeline), readInputs(body.inputs))] : [400, { error: 'pipeline' }]
}

// /saved/:id (an edit) and /saved/:id/schedule; any other id is not found (D-22).
function recipeRoute(req: IncomingMessage, path: string, helper: Helper): Promise<Answer> {
  const [, id, schedule] = path.match(RECIPE_PATH) ?? []
  if (!id) return Promise.resolve([404, { error: 'not found' }])
  if (schedule) return scheduleRoute(req, id, helper)
  return req.method === 'DELETE' ? deleteRoute(id, helper) : editRoute(req, id, helper.store)
}

// Delete on a card (UF-007): its job goes first, then the recipe and its runs.
async function deleteRoute(id: string, { store, launchd }: Helper): Promise<Answer> {
  if (!(await store.getRecipe(id))) return [404, { error: 'not found' }]
  if (!(await jobsChanged(() => launchd.remove(id)))) return [500, { error: 'launchd' }]
  await store.deleteRecipe(id)
  return [200, {}]
}

// An edit sends the whole pipeline (D-9). It is checked like Claude Code's own and classified, so
// an edit can raise a pipe to asks but never lower one (R-006, R-011); 400 names the first bad field.
async function editRoute(req: IncomingMessage, id: string, store: RecipeStore): Promise<Answer> {
  if (req.method !== 'PUT') return [405, { error: 'method' }]
  const { pipeline: value } = await readJson(req)
  const field = pipelineProblem(value)
  const pipeline = parsePipeline(value)
  if (field || !pipeline) return [400, { error: 'pipeline', field: field ?? 'pipeline' }]
  return found(await store.updatePipeline(id, classifyKinds(pipeline)))
}

// Turn on writes and loads the launchd job before the schedule is saved, so a saved schedule always
// has a job; launchd failing answers 500 launchd and leaves neither (TC-011).
async function scheduleRoute(req: IncomingMessage, id: string, { store, launchd }: Helper): Promise<Answer> {
  if (req.method !== 'PUT' && req.method !== 'DELETE') return [405, { error: 'method' }]
  if (!(await store.getRecipe(id))) return [404, { error: 'not found' }]
  const schedule = req.method === 'PUT' ? parseSchedule(await readJson(req)) : undefined
  if (req.method === 'PUT' && !schedule) return [400, { error: 'schedule' }]
  let jobGone = !schedule // a failed turn-off has still removed the plist (D-1)
  const changed = await jobsChanged(() => (schedule ? launchd.install(id, schedule) : launchd.remove(id)), (error) => (jobGone ||= error.jobChanged))
  if (changed) return found(await store.setSchedule(id, schedule))
  // A failure after the old job came down leaves no job, so the card must not stay "On" (R-18);
  // install has already removed its plist. A failure before that keeps the working schedule (D-6).
  if (jobGone) await store.setSchedule(id, undefined)
  return [500, { error: 'launchd' }]
}

// Runs a launchd change; false when launchd refused, which is logged and handed to `failed`.
async function jobsChanged(change: () => Promise<void>, failed?: (error: LaunchdError) => void): Promise<boolean> {
  try {
    await change()
    return true
  } catch (error) {
    if (!(error instanceof LaunchdError)) throw error
    console.error('Recipe schedule failed.', error.message)
    failed?.(error)
    return false
  }
}

async function documentRoute(req: IncomingMessage, encoded: string, store: RecipeStore): Promise<Answer> {
  const name = decoded(encoded)
  if (name === undefined) return [400, { error: 'name' }]
  if (req.method === 'GET') return found(await store.findDocument(name))
  if (req.method !== 'PUT') return [405, { error: 'method' }]
  const body = await readJson(req)
  const document = readDocument(body.data)
  if (!document || typeof body.fileName !== 'string') return [400, { error: 'a PDF, text or Markdown file' }]
  return [200, await store.saveDocument(name, body.fileName, document.type, document.bytes)]
}

function readDocument(value: unknown): { type: string; bytes: Buffer } | undefined {
  const [, type, data] = (typeof value === 'string' && value.match(DOCUMENT)) || []
  if (!type || !data) return undefined
  const bytes = Buffer.from(data, 'base64')
  // The type is the browser's guess from the name, so a PDF must also start like one (review R-13).
  if (type === 'application/pdf' && !bytes.subarray(0, 5).equals(PDF_START)) return undefined
  return { type, bytes }
}

// A malformed % escape is the caller's mistake, not the helper's: 400, not 500 (review R-19).
function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text)
  } catch (error) {
    if (error instanceof URIError) return undefined
    throw error
  }
}

async function runRoute(req: IncomingMessage, path: string, runs: Runs): Promise<Answer> {
  const [, id, action] = path.match(RUN_PATH) ?? []
  if (!id) return [404, { error: 'not found' }]
  if (req.method === 'GET' && !action) return found(await runs.get(id))
  // Only an explicit true is a yes; anything else is Stop (security F-4, TC-SEC-02).
  if (req.method === 'POST' && action) return [(await runs.answer(id, (await readJson(req)).allow === true)) ? 200 : 409, {}]
  return [405, { error: 'method' }]
}

async function makePipeline(body: Record<string, unknown>, claude: Claude): Promise<Answer> {
  if ('prompts' in body) return promptsRoute(body)
  if (typeof body.text === 'string' && body.text.trim()) return ask(claude, pipelineArgs({ text: body.text.slice(0, 4000) }))
  const [, type, data] = (typeof body.image === 'string' && body.image.match(IMAGE)) || []
  if (!type || !data) return [400, { error: 'steps or an image' }]
  // The real path: Read's rule names this folder, and macOS temp folders sit behind a symlink (R-2).
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'commonplace-recipe-')))
  try {
    const imagePath = join(folder, `steps.${type === 'jpeg' ? 'jpg' : type}`)
    await writeFile(imagePath, Buffer.from(data, 'base64'))
    return await ask(claude, pipelineArgs({ imagePath, folder }))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

// A prompt set's recipe is built here with no Claude call (D-6, D-21); classifying leaves `prompt` pipes alone.
function promptsRoute(body: Record<string, unknown>): Answer {
  const pipeline = promptPipeline(body)
  return pipeline ? [200, classifyKinds(pipeline)] : [400, { error: 'prompts' }]
}

// Claude Code's pipeline, classified (D-8). Zero pipes means the text wasn't steps toward an outcome
// (D-11, 422, the user rewrites it); any other shape is Claude Code answering wrongly (502).
async function ask(claude: Claude, args: string[]): Promise<Answer> {
  const structured = readAnswer(await claude(args))?.structured
  const pipeline = parsePipeline(structured)
  if (pipeline) return [200, classifyKinds(pipeline)]
  const steps = (structured as { steps?: unknown } | undefined)?.steps
  return Array.isArray(steps) && steps.length === 0 ? [422, { error: 'not-a-recipe' }] : [502, { error: 'Claude Code did not return a pipeline' }]
}

// The app sends only which recipe to run; the helper reads it from disk, and the run reads its
// documents when each stretch of it starts.
async function startRun(body: Record<string, unknown>, runs: Runs, store: RecipeStore): Promise<Answer> {
  const recipe = typeof body.recipeId === 'string' ? await store.getRecipe(body.recipeId) : undefined
  if (!recipe) return [404, { error: 'recipe' }]
  // One run per recipe at a time (D-7): a second tab or a double submit can't start another (R-9).
  if (recipe.activeRun) return [409, { error: 'running' }]
  const started = await runs.start(recipe)
  return started ? [201, started] : [409, { error: 'running' }]
}

// The Recipes tab's count (D-13): GET /runs?status=waiting. Only that one list exists.
async function waitingRuns(req: IncomingMessage, runs: Runs): Promise<Answer> {
  const status = new URL(req.url ?? '/', 'http://localhost').searchParams.get('status')
  if (status !== 'waiting') return [400, { error: 'status=waiting' }]
  return [200, await runs.waiting()]
}

function readInputs(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  const entries = Object.entries(value).filter(([, v]) => typeof v === 'string').slice(0, 8)
  return Object.fromEntries(entries.map(([k, v]) => [k.slice(0, 80), String(v).slice(0, 300)]))
}

function found(run: object | undefined): Answer {
  return run ? [200, run] : [404, { error: 'not found' }]
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) return req.destroy(new Error('body too large'))
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => resolve(parseObject(Buffer.concat(chunks).toString())))
  })
}

function parseObject(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

