import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { parsePipeline } from '../../src/recipes/pipeline.ts'
import { type Claude, claudeCli, readAnswer } from './claude.ts'
import { pipelineArgs, type RunFiles } from './prompts.ts'
import { Runs } from './runs.ts'

const ROUTE = '/api/recipes'
const MAX_BODY = 8 * 1024 * 1024 // a phone screenshot as base64, with room to spare
const IMAGE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/
// Documents a recipe may take (D5): what Claude Code's Read tool can open.
const DOCUMENT = /^data:(application\/pdf|text\/plain|text\/markdown);base64,([A-Za-z0-9+/=]+)$/
const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/markdown': 'md' }

// The local helper (D1): starts Claude Code on this machine for the app's own page only. Mounted in
// `vite` and `vite preview` like page-meta, so it exists only where Commonplace runs locally; the
// demo has none. Another site in the browser can't use it: every request must be same-origin.
export function recipesPlugin(claude: Claude = claudeCli()): Plugin {
  const runs = new Runs(claude)
  const handle = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (!path.startsWith(`${ROUTE}/`)) return next()
    if (!sameOrigin(req)) return send(res, 403, { error: 'origin' })
    route(req, path.slice(ROUTE.length), runs, claude).then(
      ([status, body]) => send(res, status, body),
      (error: unknown) => {
        console.error('Recipe request failed.', error instanceof Error ? error.name : '')
        send(res, 500, { error: 'internal' })
      },
    )
  }
  return {
    name: 'commonplace-recipes',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  }
}

type Answer = [number, object]

async function route(req: IncomingMessage, path: string, runs: Runs, claude: Claude): Promise<Answer> {
  if (req.method === 'POST' && path === '/pipeline') return makePipeline(await readJson(req), claude)
  if (req.method === 'POST' && path === '/runs') return startRun(await readJson(req), runs)
  return runRoute(req, path, runs)
}

async function runRoute(req: IncomingMessage, path: string, runs: Runs): Promise<Answer> {
  const [, id, action] = path.match(/^\/runs\/([0-9a-f-]{36})(\/answer)?$/) ?? []
  if (!id) return [404, { error: 'not found' }]
  if (req.method === 'GET' && !action) return found(runs.get(id))
  if (req.method === 'POST' && action) return [runs.answer(id, (await readJson(req)).allow === true) ? 200 : 409, {}]
  return [405, { error: 'method' }]
}

async function makePipeline(body: Record<string, unknown>, claude: Claude): Promise<Answer> {
  if (typeof body.text === 'string' && body.text.trim()) return ask(claude, pipelineArgs({ text: body.text.slice(0, 4000) }))
  const [, type, data] = (typeof body.image === 'string' && body.image.match(IMAGE)) || []
  if (!type || !data) return [400, { error: 'steps or an image' }]
  const folder = await mkdtemp(join(tmpdir(), 'commonplace-recipe-'))
  try {
    const imagePath = join(folder, `steps.${type === 'jpeg' ? 'jpg' : type}`)
    await writeFile(imagePath, Buffer.from(data, 'base64'))
    return await ask(claude, pipelineArgs({ imagePath, folder }))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

async function ask(claude: Claude, args: string[]): Promise<Answer> {
  const pipeline = parsePipeline(readAnswer(await claude(args))?.structured)
  return pipeline ? [200, pipeline] : [502, { error: 'Claude Code did not return a pipeline' }]
}

async function startRun(body: Record<string, unknown>, runs: Runs): Promise<Answer> {
  const pipeline = parsePipeline(body.pipeline)
  if (!pipeline) return [400, { error: 'pipeline' }]
  const fileInputs = pipeline.inputs.filter((input) => input.kind === 'file').map((input) => input.name)
  const files = await writeFiles(body.files, fileInputs)
  if (files === 'bad') return [400, { error: 'files' }]
  return [201, runs.start(pipeline, readInputs(body.inputs), files)]
}

// Writes the run's documents to a folder of their own, named after the pipeline's file inputs only.
// The folder is removed when the run ends (Runs).
async function writeFiles(value: unknown, names: string[]): Promise<RunFiles | undefined | 'bad'> {
  if (typeof value !== 'object' || value === null) return undefined
  const given = names.flatMap((name) => {
    const match = (value as Record<string, unknown>)[name]
    const [, type, data] = (typeof match === 'string' && match.match(DOCUMENT)) || []
    return type && data ? [{ name, type, data }] : []
  })
  if (given.length === 0) return Object.keys(value).length > 0 ? 'bad' : undefined
  const folder = await mkdtemp(join(tmpdir(), 'commonplace-run-'))
  const paths: Record<string, string> = {}
  for (const [index, file] of given.entries()) {
    const path = join(folder, `document-${index + 1}.${EXTENSION[file.type]}`)
    paths[file.name] = path
    await writeFile(path, Buffer.from(file.data, 'base64'))
  }
  return { folder, paths }
}

function readInputs(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  const entries = Object.entries(value).filter(([, v]) => typeof v === 'string').slice(0, 8)
  return Object.fromEntries(entries.map(([k, v]) => [k.slice(0, 80), String(v).slice(0, 300)]))
}

function found(run: object | undefined): Answer {
  return run ? [200, run] : [404, { error: 'not found' }]
}

// Browsers send Sec-Fetch-Site on every fetch; anything but the app's own page is refused, and an
// Origin header, when present, must name this server.
export function sameOrigin(req: IncomingMessage): boolean {
  if (req.headers['sec-fetch-site'] !== 'same-origin') return false
  const origin = req.headers.origin
  return origin === undefined || origin === `http://${req.headers.host}`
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

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
