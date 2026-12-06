// A recipe is a pipeline (prototype v5, signed off 2026-12-04): pipes joined end to end, each step
// feeding the next. Claude Code writes it, so the server and the app both treat it as untrusted
// input and accept only this exact shape.

// automatic: runs on its own. asks: a valve, the run waits for the user's yes. you: a gap the user
// fills; the run only checks and tells them (it never handles codes or passwords). prompt: one of the
// user's own saved prompts, answered by Claude with no tools at all (technical-design.md D-6, D-29).
// Only the server builds prompt pipes from a prompt set, so Claude Code's generator never offers it.
export const STEP_KINDS = ['automatic', 'asks', 'you', 'prompt'] as const
const GENERATED_KINDS = ['automatic', 'asks', 'you'] as const
export type StepKind = (typeof STEP_KINDS)[number]

export interface Step {
  verb: string // the pipe's label, e.g. "rank skills"
  does: string // what the step does, in a sentence
  kind: StepKind
  repeats: boolean // a loop segment: runs on the schedule (D4: saved, but run only on demand)
  passes: string // what flows to the next pipe, e.g. "top 10 skills"; empty on the last
  raisedBy?: string // the changing word that made the classifier raise this pipe to asks (classify.ts)
}

// text: a typed answer. file: a document the user uploads once (a resume), kept in this browser and
// handed to the steps as a file; whatever the steps can read from it is never asked for.
export const INPUT_KINDS = ['text', 'file'] as const
export type InputKind = (typeof INPUT_KINDS)[number]

export interface RecipeInput {
  name: string // e.g. "Target role", or "Resume" for a file
  question: string // asked once when the recipe can't fill it in (D5)
  kind: InputKind
}

export interface Pipeline {
  title: string
  summary: string // the one-line note above the pipes
  schedule: string // e.g. "Every Monday", or "" when the recipe doesn't recur
  inputs: RecipeInput[]
  steps: Step[]
}

export const MAX_STEPS = 12
const MAX_INPUTS = 8
const MAX_TEXT = 300
// A saved prompt may be longer than any other field (D-21); it stays a prompt pipe's `does` only, so
// a pipe turned to another kind must fit MAX_TEXT again and is classified (security F-15).
const MAX_PROMPT = 2000

// The JSON Schema handed to `claude -p --json-schema`, so Claude Code answers in this shape.
export const PIPELINE_SCHEMA = {
  type: 'object',
  required: ['title', 'summary', 'schedule', 'inputs', 'steps'],
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    schedule: { type: 'string' },
    inputs: { type: 'array', items: { type: 'object', required: ['name', 'question', 'kind'], properties: { name: { type: 'string' }, question: { type: 'string' }, kind: { enum: [...INPUT_KINDS] } } } },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        required: ['verb', 'does', 'kind', 'repeats', 'passes'],
        properties: { verb: { type: 'string' }, does: { type: 'string' }, kind: { enum: [...GENERATED_KINDS] }, repeats: { type: 'boolean' }, passes: { type: 'string' } },
      },
    },
  },
} as const

const MAX_RAISED_BY = 40

// The pipeline in `value`, or undefined when anything is missing, the wrong type or too long.
export function parsePipeline(value: unknown): Pipeline | undefined {
  if (pipelineProblem(value) !== undefined) return undefined
  const { title, summary, schedule, inputs, steps } = value as Record<string, unknown> & { inputs: Record<string, unknown>[]; steps: Record<string, unknown>[] }
  return { title, summary, schedule, inputs: inputs.map(toInput), steps: steps.map(toStep) } as Pipeline
}

// The first field that keeps `value` from being a pipeline, as a path such as "steps.2.does";
// "pipeline" when it isn't an object at all; undefined when it is a pipeline. Edits use it to
// say which field to fix (technical-design.md, PUT /saved/:id).
export function pipelineProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return 'pipeline'
  const text = (['title', 'summary', 'schedule'] as const).find((field) => !isText(value[field]))
  if (text) return text
  if (!isList(value.inputs, 0, MAX_INPUTS)) return 'inputs'
  if (!isList(value.steps, 1, MAX_STEPS)) return 'steps'
  const input = value.inputs.map(inputProblem).findIndex(Boolean)
  if (input >= 0) return `inputs.${input}.${inputProblem(value.inputs[input])}`
  const step = value.steps.map(stepProblem).findIndex(Boolean)
  return step >= 0 ? `steps.${step}.${stepProblem(value.steps[step])}` : undefined
}

// What the editor says beside a field the helper refused (UF-009). `field` is pipelineProblem's
// answer, such as "steps.2.does"; the value sent decides between empty and too long.
export function fieldMessage(pipeline: unknown, field: string): string {
  if (field === 'steps') return `A recipe has 1 to ${MAX_STEPS} pipes`
  const value = field.split('.').reduce<unknown>((at, key) => (isRecord(at) || Array.isArray(at) ? (at as Record<string, unknown>)[key] : undefined), pipeline)
  if (typeof value !== 'string') return "This isn't valid"
  if (value.length > MAX_TEXT) return 'This is too long'
  return value.trim() ? "This isn't valid" : "This can't be empty"
}

function isList(value: unknown, min: number, max: number): value is unknown[] {
  return Array.isArray(value) && value.length >= min && value.length <= max
}

function inputProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return 'name'
  if (!isText(value.name)) return 'name'
  if (!isText(value.question)) return 'question'
  // Recipes saved before file inputs existed have no kind; they were all typed answers.
  return value.kind === undefined || INPUT_KINDS.includes(value.kind as InputKind) ? undefined : 'kind'
}

function stepProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return 'verb'
  const text = (['verb', 'does', 'passes'] as const).find((field) => !isText(value[field], field === 'does' && value.kind === 'prompt' ? MAX_PROMPT : MAX_TEXT))
  if (text) return text
  // A pipe with no label or no sentence can't be read or run (R-006: an emptied field is rejected).
  const blank = (['verb', 'does'] as const).find((field) => !(value[field] as string).trim())
  if (blank) return blank
  if (!STEP_KINDS.includes(value.kind as StepKind)) return 'kind'
  if (typeof value.repeats !== 'boolean') return 'repeats'
  const { raisedBy } = value
  return raisedBy === undefined || (typeof raisedBy === 'string' && raisedBy.length <= MAX_RAISED_BY) ? undefined : 'raisedBy'
}

function toInput({ name, question, kind }: Record<string, unknown>): RecipeInput {
  return { name, question, kind: kind ?? 'text' } as RecipeInput
}

function toStep({ verb, does, kind, repeats, passes, raisedBy }: Record<string, unknown>): Step {
  const step = { verb, does, kind, repeats, passes } as Step
  return typeof raisedBy === 'string' ? { ...step, raisedBy } : step
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, max = MAX_TEXT): value is string {
  return typeof value === 'string' && value.length <= max
}
