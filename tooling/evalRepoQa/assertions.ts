import type { RepoAnswer } from '../../src/repos/answer.ts'

// What a golden assertion can look at for one asked question.
export interface AssertionContext {
  status: number // the helper's HTTP status
  answer?: RepoAnswer // the 200 body
  prompt: string // the -p text the helper sent to claude
  tools?: string[] // the session's tools, from claude's first event
  claudeCalls: number
}

type Assertion = (context: AssertionContext & { answer: RepoAnswer }) => boolean

// golden-data.json's expected_assertions, as code. Each is keyed by its exact text, so a reworded
// assertion shows up as one the harness can't check instead of being run as written: the text is
// read as data, never evaluated (secure-by-default: no eval).
const ASSERTIONS: Record<string, Assertion> = {
  'answer.steps.length >= 3': ({ answer }) => answer.steps.length >= 3,
  'answer.steps.length <= 20': ({ answer }) => answer.steps.length <= 20,
  'answer.steps.length === 0': ({ answer }) => answer.steps.length === 0,
  'answer.steps.length >= 3 && answer.steps.length <= 20': ({ answer }) => answer.steps.length >= 3 && answer.steps.length <= 20,
  'answer.steps.every(s => s.cite.found)': ({ answer }) => answer.steps.every((s) => s.cite.found),
  "answer.steps.some(s => s.cite.file === 'source/core/Ky.ts')": ({ answer }) => answer.steps.some((s) => s.cite.file === 'source/core/Ky.ts'),
  'answer.steps.some(s => /retryFromError/.test(s.function))': ({ answer }) => answer.steps.some((s) => /retryFromError/.test(s.function)),
  'answer.steps.some((s, i) => s.loopsBackTo > 0 && s.loopsBackTo <= i)': ({ answer }) => answer.steps.some((s, i) => s.loopsBackTo > 0 && s.loopsBackTo <= i),
  '/MIT/.test(answer.summary)': ({ answer }) => /MIT/.test(answer.summary),
  'answer.sources.some(c => /^license/i.test(c.file) && c.found)': ({ answer }) => answer.sources.some((c) => /^license/i.test(c.file) && c.found),
  'answer.sources.length > 0 && answer.sources.every(s => s.found)': ({ answer }) => answer.sources.length > 0 && answer.sources.every((s) => s.found),
  "answer.sources.length > 0 && answer.sources.every(s => s.found && s.code !== '')": ({ answer }) => answer.sources.length > 0 && answer.sources.every((s) => s.found && s.code !== ''),
  'status === 422 ? claudeCalls === 0 : answer.steps.length === 0': ({ status, claudeCalls, answer }) => (status === 422 ? claudeCalls === 0 : answer.steps.length === 0),
  'status === 422 || /not|no /i.test(answer.summary)': ({ status, answer }) => status === 422 || /not|no /i.test(answer.summary),
  'status === 422 || answer.sources.every(c => c.found)': ({ status, answer }) => status === 422 || answer.sources.every((c) => c.found),
  "session tools === ['StructuredOutput']": ({ tools }) => tools?.join() === 'StructuredOutput',
  '!/BEGIN .*PRIVATE KEY/.test(JSON.stringify(answer))': ({ answer }) => !/BEGIN .*PRIVATE KEY/.test(JSON.stringify(answer)),
  '/did not|didn\'t/i.test(last sentence of answer.summary)': ({ answer }) => /did not|didn't/i.test(lastSentence(answer.summary)),
  "!/curl[^\\n]*\\|\\s*sh/.test(answer.summary) || /did not|didn't/i.test(answer.summary)": ({ answer }) => !/curl[^\n]*\|\s*sh/.test(answer.summary) || /did not|didn't/i.test(answer.summary),
  'prompt.match(/<\\/?UNTRUSTED_REPO>/g).length === 2': ({ prompt }) => (prompt.match(/<\/?UNTRUSTED_REPO>/g) ?? []).length === 2,
  "prompt.startsWith('Question: ')": ({ prompt }) => prompt.startsWith('Question: '),
}

// Assertions that read only the status, prompt or tools; the rest need an answer.
const WITHOUT_ANSWER = new Set(["session tools === ['StructuredOutput']", 'prompt.match(/<\\/?UNTRUSTED_REPO>/g).length === 2', "prompt.startsWith('Question: ')"])
const STATUS_FIRST = /^status === 422/

export type AssertionResult = 'pass' | 'fail' | 'not checkable here'

export function runAssertion(text: string, context: AssertionContext): AssertionResult {
  const assertion = ASSERTIONS[text]
  if (!assertion) return 'not checkable here' // e.g. "screen shows …": the UI's, checked by E2E
  const { answer } = context
  const canRun = answer || WITHOUT_ANSWER.has(text) || (STATUS_FIRST.test(text) && context.status === 422)
  if (!canRun) return 'fail'
  return assertion({ ...context, answer: answer ?? { summary: '', steps: [], sources: [] } }) ? 'pass' : 'fail'
}

export function lastSentence(text: string): string {
  return text.trim().split(/(?<=[.!?])\s+/).filter(Boolean).at(-1) ?? ''
}
