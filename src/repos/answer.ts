// What a question about a followed repo comes back as (prototype v5, .sdlc/repo-qa). A question about
// how something runs gets a call trace: steps in the order control flows, each joined to the next by
// the call that leads there. Any other question gets no steps, only its sources.

export interface Citation {
  file: string // relative to the repo's root
  lines: string // "18-42" or "6"
  found: boolean // the helper checked the file is in the repo
  code: string // the cited lines, read by the helper; text, never markup
}

export interface TraceStep {
  module: string
  function: string
  what: string
  next: string // the call that leads to the next step; "" on the last
  loopsBackTo: number // the step number a loop returns to; 0 for none
  cite: Citation
}

export interface RepoAnswer {
  summary: string
  steps: TraceStep[]
  sources: Citation[]
}

// The shape Claude Code is asked for (--json-schema). The helper adds `found` and `code` itself.
const CITE = { type: 'object', properties: { file: { type: 'string' }, lines: { type: 'string' } }, required: ['file', 'lines'] }
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          module: { type: 'string' },
          function: { type: 'string' },
          file: { type: 'string' },
          lines: { type: 'string' },
          what: { type: 'string' },
          next: { type: 'string' },
          loops_back_to: { type: 'integer' },
        },
        required: ['module', 'function', 'file', 'lines', 'what', 'next', 'loops_back_to'],
      },
    },
    sources: { type: 'array', items: CITE },
  },
  required: ['summary', 'steps', 'sources'],
}

export function isRepoAnswer(value: unknown): value is RepoAnswer {
  if (!isObject(value) || typeof value.summary !== 'string') return false
  return Array.isArray(value.steps) && value.steps.every(isStep) && Array.isArray(value.sources) && value.sources.every(isCitation)
}

function isStep(value: unknown): value is TraceStep {
  if (!isObject(value)) return false
  const texts = [value.module, value.function, value.what, value.next]
  return texts.every((text) => typeof text === 'string') && typeof value.loopsBackTo === 'number' && isCitation(value.cite)
}

function isCitation(value: unknown): value is Citation {
  if (!isObject(value)) return false
  return typeof value.file === 'string' && typeof value.lines === 'string' && typeof value.found === 'boolean' && typeof value.code === 'string'
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
