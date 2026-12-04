import { type Pipeline, parsePipeline } from './pipeline'
import { type RunView, parseRunView } from './run'

// Calls to the local helper (server/recipes). It exists only where Commonplace runs on this
// machine; anywhere else (a static host, the demo) every call fails with HELPER_MISSING.
export const HELPER_MISSING = 'Recipes need Commonplace running on this computer, with Claude Code installed.'

export type Source = { text: string } | { image: string }

export async function makePipeline(source: Source): Promise<Pipeline> {
  const pipeline = parsePipeline(await call('/api/recipes/pipeline', source))
  if (!pipeline) throw new Error('Claude Code answered in the wrong shape.')
  return pipeline
}

// `files`: the run's documents as data: URLs, by input name (documentsFor).
export async function startRun(pipeline: Pipeline, inputs: Record<string, string>, files: Record<string, string>): Promise<RunView> {
  return run(await call('/api/recipes/runs', { pipeline, inputs, files }))
}

export async function getRun(id: string): Promise<RunView> {
  return run(await call(`/api/recipes/runs/${id}`))
}

export async function answerRun(id: string, allow: boolean): Promise<void> {
  await call(`/api/recipes/runs/${id}/answer`, { allow })
}

function run(value: unknown): RunView {
  const view = parseRunView(value)
  if (!view) throw new Error('The run answered in the wrong shape.')
  return view
}

async function call(path: string, body?: object): Promise<unknown> {
  const response = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  if (response.status === 404) throw new Error(HELPER_MISSING)
  if (!response.ok) throw new Error(`The recipe helper answered ${response.status}.`)
  return response.json()
}
