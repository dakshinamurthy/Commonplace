import { MAX_STEPS, type Pipeline } from './pipeline.ts'

// A prompt set's recipe is built here, not by Claude Code (technical-design.md D-6, D-21): one
// tool-less `prompt` pipe per saved prompt, each answered on its own (D-13, D-30).
const MAX_PROMPTS = 20
const MAX_PROMPT = 2000
const MAX_TITLE = 200

// Answers undefined for a body that is not 1–20 non-empty prompts of at most 2000 characters with an
// optional text title; the route turns that into 400 { error: "prompts" }.
export function promptPipeline(body: { prompts?: unknown; title?: unknown }): Pipeline | undefined {
  const { prompts, title = 'Prompts' } = body
  if (typeof title !== 'string' || !isPromptList(prompts)) return undefined
  const kept = prompts.slice(0, MAX_STEPS)
  return {
    title: title.trim().slice(0, MAX_TITLE) || 'Prompts',
    summary: summaryFor(kept.length, prompts.length),
    schedule: '',
    inputs: [],
    steps: kept.map((does, i) => ({ verb: `Prompt ${i + 1}`, does, kind: 'prompt', repeats: false, passes: '' })),
  }
}

function isPromptList(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_PROMPTS) return false
  return value.every((prompt) => typeof prompt === 'string' && prompt.trim() !== '' && prompt.length <= MAX_PROMPT)
}

// The hint (D-21): a recipe holds MAX_STEPS pipes, so a longer set says how many were left out.
function summaryFor(kept: number, all: number): string {
  if (kept === all) return `Answers ${all} saved prompt${all === 1 ? '' : 's'}, each on its own, with no tools.`
  return `Answers the first ${kept} of ${all} saved prompts, each on its own, with no tools. A recipe holds ${MAX_STEPS} pipes.`
}
