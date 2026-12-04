// A recipe is a pipeline (prototype v5, signed off 2026-12-04): pipes joined end to end, each step
// feeding the next. Claude Code writes it, so the server and the app both treat it as untrusted
// input and accept only this exact shape.

// automatic: runs on its own. asks: a valve, the run waits for the user's yes. you: a gap the user
// fills; the run only checks and tells them (it never handles codes or passwords).
export const STEP_KINDS = ['automatic', 'asks', 'you'] as const
export type StepKind = (typeof STEP_KINDS)[number]

export interface Step {
  verb: string // the pipe's label, e.g. "rank skills"
  does: string // what the step does, in a sentence
  kind: StepKind
  repeats: boolean // a loop segment: runs on the schedule (D4: saved, but run only on demand)
  passes: string // what flows to the next pipe, e.g. "top 10 skills"; empty on the last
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
  schedule: string // e.g. "Every Monday", or "" when nothing repeats
  inputs: RecipeInput[]
  steps: Step[]
}

const MAX_STEPS = 12
const MAX_INPUTS = 8
const MAX_TEXT = 300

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
        properties: { verb: { type: 'string' }, does: { type: 'string' }, kind: { enum: [...STEP_KINDS] }, repeats: { type: 'boolean' }, passes: { type: 'string' } },
      },
    },
  },
} as const

// The pipeline in `value`, or undefined when anything is missing, the wrong type or too long.
export function parsePipeline(value: unknown): Pipeline | undefined {
  if (!isRecord(value)) return undefined
  const { title, summary, schedule, inputs, steps } = value
  if (!isText(title) || !isText(summary) || !isText(schedule)) return undefined
  if (!isList(inputs, 0, MAX_INPUTS) || !isList(steps, 1, MAX_STEPS)) return undefined
  const parsedInputs = inputs.map(parseInput)
  const parsedSteps = steps.map(parseStep)
  if (parsedInputs.some((i) => !i) || parsedSteps.some((s) => !s)) return undefined
  return { title, summary, schedule, inputs: parsedInputs as RecipeInput[], steps: parsedSteps as Step[] }
}

function isList(value: unknown, min: number, max: number): value is unknown[] {
  return Array.isArray(value) && value.length >= min && value.length <= max
}

function parseInput(value: unknown): RecipeInput | undefined {
  if (!isRecord(value) || !isText(value.name) || !isText(value.question)) return undefined
  // Recipes saved before file inputs existed have no kind; they were all typed answers.
  const kind = value.kind ?? 'text'
  if (!INPUT_KINDS.includes(kind as InputKind)) return undefined
  return { name: value.name, question: value.question, kind: kind as InputKind }
}

function parseStep(value: unknown): Step | undefined {
  if (!isRecord(value)) return undefined
  const { verb, does, kind, repeats, passes } = value
  if (!isText(verb) || !isText(does) || !isText(passes) || typeof repeats !== 'boolean') return undefined
  if (!STEP_KINDS.includes(kind as StepKind)) return undefined
  return { verb, does, kind: kind as StepKind, repeats, passes }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT
}
