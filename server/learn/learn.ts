import type { Claude } from '../store/claude.ts'
import type { Store } from '../store/database.ts'
import { RequestError } from '../store/requestError.ts'
import { type Claim, readAnswer, readCourse, readDeck, Ungrounded } from './grounding.ts'
import { createLearning, failLearning, finishLearning, type LearningSummary, type SourceRef } from './learnStore.ts'
import { askArgs, inputOf, type Kind, learnArgs, type Level } from './prompts.ts'
import { retrieveNotes, type SourceNote } from './retrieve.ts'

// Ask a question of the whole collection, or turn a topic into a course or a deck (ask-collection
// spike). Only the notes retrieval picks are sent; when it picks none, Claude is not called and the
// answer is "No results found" (DoD 2). Claude runs locked down with no tools (store/claude.ts).

const MAX_QUESTION = 1000
const MAX_TOPIC = 200
// A course or deck is longer to write than an answer; the runner's default two minutes is short.
const LEARN_TIMEOUT = 5 * 60 * 1000
// Paid runs the user can start at once: one Ask, and a few generations (security F-9 in pdf-ingest).
const MAX_GENERATING = 2

export type AskResult = { kind: 'answered'; sentences: Claim[]; sources: SourceRef[] } | { kind: 'no-match' }

let asking = false
const generating = new Set<string>()

export async function askCollection(store: Store, question: unknown, claude: Claude): Promise<AskResult> {
  const asked = checkedText(question, MAX_QUESTION, 'Ask a question')
  if (asking) throw new RequestError(409, 'Claude is already answering a question.')
  asking = true
  try {
    return await answer(store, asked, claude)
  } finally {
    asking = false
  }
}

async function answer(store: Store, question: string, claude: Claude): Promise<AskResult> {
  const notes = await retrieveNotes(store, question)
  if (notes.length === 0) return { kind: 'no-match' }
  const sent = notes.map((note) => note.id)
  try {
    const sentences = readAnswer(await claude(askArgs(), inputOf(question, notes)), sent)
    return { kind: 'answered', sentences, sources: sourcesOf(notes, sentences) }
  } catch (error) {
    if (error instanceof Ungrounded && error.reason === 'not-found') return { kind: 'no-match' }
    throw error
  }
}

// The notes the answer cites, in the order they were first cited.
function sourcesOf(notes: SourceNote[], sentences: Claim[]): SourceRef[] {
  const cited = [...new Set(sentences.flatMap((sentence) => sentence.notes))]
  return cited.map((id) => notes.find((note) => note.id === id)!).map(({ id, title, source }) => ({ id, title, source }))
}

export type LearnRequest = { kind: Kind; topic: string; level: Level }

// Answers at once with the saved row; the run goes on in the background (DoD 5) and writes its
// outcome to the row, so a reload or a later visit sees it.
export async function startLearning(store: Store, body: Record<string, unknown>, claude: Claude): Promise<LearningSummary | { kind: 'no-match' }> {
  const { kind, topic, level } = learnRequestOf(body)
  const notes = await retrieveNotes(store, topic)
  if (notes.length === 0) return { kind: 'no-match' }
  if (generating.size >= MAX_GENERATING) throw new RequestError(429, 'Two courses or decks are already being made. Try again when one is ready.')
  const row = await createLearning(store, kind, topic, level)
  generating.add(row.id)
  void generate(store, { id: row.id, kind, topic, level, notes }, claude).finally(() => generating.delete(row.id))
  return row
}

type Job = LearnRequest & { id: string; notes: SourceNote[] }

async function generate(store: Store, { id, kind, topic, level, notes }: Job, claude: Claude): Promise<void> {
  const sent = notes.map((note) => note.id)
  try {
    const printed = await claude(learnArgs(kind, level), inputOf(topic, notes), { timeoutMs: LEARN_TIMEOUT })
    const content = kind === 'course' ? readCourse(printed, sent) : readDeck(printed, sent)
    await finishLearning(store, id, content, sent)
  } catch (error) {
    // The reason is a fixed word: Claude's output may repeat note text, so none of it is logged.
    const failure = error instanceof Ungrounded ? (error.reason === 'not-found' ? 'not-found' : 'ungrounded') : 'claude'
    console.error('A course or deck failed.', failure)
    await failLearning(store, id, failure)
  }
}

function learnRequestOf(body: Record<string, unknown>): LearnRequest {
  const kind = body.kind === 'course' || body.kind === 'deck' ? body.kind : undefined
  const level = ['beginner', 'intermediate', 'advanced'].includes(String(body.level)) ? (body.level as Level) : undefined
  if (!kind || !level) throw new RequestError(400, 'Choose a course or a deck, and a level.')
  return { kind, level, topic: checkedText(body.topic, MAX_TOPIC, 'Name a topic') }
}

function checkedText(value: unknown, max: number, ask: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new RequestError(400, `${ask} of at most ${max} characters.`)
  return value.trim()
}
