// What Claude may answer for Ask and Learn, and the check that keeps every claim tied to a note it
// was sent (ask-collection DoD 1: "Every answer has to be from my corpus").
//
// Claude answers in sentences, each naming the numbers of the notes it came from. A sentence that
// names no note it was sent is dropped; a lesson, quiz or card left with nothing is refused whole,
// so nothing ungrounded is ever shown or saved. The numbers are turned into note ids here, so the
// app never sees a number it could map to the wrong note.

export type Claim = { text: string; notes: string[] } // note ids
export type Lesson = { title: string; body: Claim[]; quiz: Quiz }
export type Quiz = { question: string; options: string[]; answer: number; notes: string[] }
export type Card = { concept: string; heading: string; scenario: Claim[]; takeaway: Claim[] }
export type Course = { title: string; lessons: Lesson[] }
export type Deck = { title: string; cards: Card[] }

export const MIN_LESSONS = 3
export const MAX_LESSONS = 5
export const MIN_CARDS = 3
export const MAX_CARDS = 8
const MAX_TEXT = 1200
const MAX_TITLE = 120

const CLAIMS = {
  type: 'array',
  minItems: 1,
  maxItems: 12,
  items: {
    type: 'object',
    properties: { text: { type: 'string', maxLength: MAX_TEXT }, notes: { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1 } } },
    required: ['text', 'notes'],
    additionalProperties: false,
  },
}
const NOTE_NUMBERS = { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1 } }

// `found: false` is how Claude says the notes don't answer the question (DoD 2: "no results found").
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: { found: { type: 'boolean' }, sentences: CLAIMS },
  required: ['found', 'sentences'],
  additionalProperties: false,
}

export const COURSE_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    title: { type: 'string', maxLength: MAX_TITLE },
    lessons: {
      type: 'array',
      maxItems: MAX_LESSONS,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: MAX_TITLE },
          body: CLAIMS,
          quiz: {
            type: 'object',
            properties: { question: { type: 'string' }, options: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'string' } }, answer: { type: 'integer', minimum: 0 }, notes: NOTE_NUMBERS },
            required: ['question', 'options', 'answer', 'notes'],
            additionalProperties: false,
          },
        },
        required: ['title', 'body', 'quiz'],
        additionalProperties: false,
      },
    },
  },
  required: ['found', 'title', 'lessons'],
  additionalProperties: false,
}

export const DECK_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    title: { type: 'string', maxLength: MAX_TITLE },
    cards: {
      type: 'array',
      maxItems: MAX_CARDS,
      items: {
        type: 'object',
        properties: { concept: { type: 'string', maxLength: MAX_TITLE }, heading: { type: 'string', maxLength: MAX_TITLE }, scenario: CLAIMS, takeaway: CLAIMS },
        required: ['concept', 'heading', 'scenario', 'takeaway'],
        additionalProperties: false,
      },
    },
  },
  required: ['found', 'title', 'cards'],
  additionalProperties: false,
}

// Why a reply can't be used. `not-found` is Claude saying the notes don't cover it.
export class Ungrounded extends Error {
  readonly reason: 'not-found' | 'shape' | 'uncited'
  constructor(reason: 'not-found' | 'shape' | 'uncited') {
    super(`Claude's reply can't be used: ${reason}`)
    this.reason = reason
  }
}

// `sent` lists the ids of the notes in the order they were numbered (1-based in the prompt).
export function readAnswer(printed: string, sent: string[]): Claim[] {
  const body = structured(printed)
  if (body.found === false) throw new Ungrounded('not-found')
  return claims(body.sentences, sent)
}

export function readCourse(printed: string, sent: string[]): Course {
  const body = structured(printed)
  if (body.found === false) throw new Ungrounded('not-found')
  if (!Array.isArray(body.lessons)) throw new Ungrounded('shape')
  const lessons = body.lessons.map((lesson) => readLesson(objectOf(lesson), sent))
  if (lessons.length < MIN_LESSONS || lessons.length > MAX_LESSONS) throw new Ungrounded('shape')
  return { title: title(body.title), lessons }
}

export function readDeck(printed: string, sent: string[]): Deck {
  const body = structured(printed)
  if (body.found === false) throw new Ungrounded('not-found')
  if (!Array.isArray(body.cards)) throw new Ungrounded('shape')
  const cards = body.cards.map((card) => readCard(objectOf(card), sent))
  if (cards.length < MIN_CARDS || cards.length > MAX_CARDS) throw new Ungrounded('shape')
  return { title: title(body.title), cards }
}

function readLesson(lesson: Record<string, unknown>, sent: string[]): Lesson {
  return { title: title(lesson.title), body: claims(lesson.body, sent), quiz: readQuiz(objectOf(lesson.quiz), sent) }
}

function readQuiz(quiz: Record<string, unknown>, sent: string[]): Quiz {
  const options = Array.isArray(quiz.options) ? quiz.options.map((option) => text(option, MAX_TITLE)).filter(Boolean) : []
  const answer = Number(quiz.answer)
  const question = text(quiz.question, MAX_TEXT)
  if (!question || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Ungrounded('shape')
  return { question, options, answer, notes: cited(quiz.notes, sent) }
}

function readCard(card: Record<string, unknown>, sent: string[]): Card {
  return { concept: title(card.concept), heading: title(card.heading), scenario: claims(card.scenario, sent), takeaway: claims(card.takeaway, sent) }
}

// Keeps the sentences that cite a note that was sent; none left refuses the block.
function claims(value: unknown, sent: string[]): Claim[] {
  if (!Array.isArray(value)) throw new Ungrounded('shape')
  const kept = value.flatMap((item) => {
    const claim = objectOf(item)
    const words = text(claim.text, MAX_TEXT)
    const notes = notesOf(claim.notes, sent)
    return words && notes.length > 0 ? [{ text: words, notes }] : []
  })
  if (kept.length === 0) throw new Ungrounded('uncited')
  return kept
}

function cited(value: unknown, sent: string[]): string[] {
  const notes = notesOf(value, sent)
  if (notes.length === 0) throw new Ungrounded('uncited')
  return notes
}

function notesOf(value: unknown, sent: string[]): string[] {
  if (!Array.isArray(value)) return []
  const ids = value.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= sent.length).map((n) => sent[n - 1]!)
  return [...new Set(ids)]
}

// `--output-format json` prints one result object; the answer is its structured_output.
function structured(printed: string): Record<string, unknown> {
  try {
    const body = objectOf(JSON.parse(printed))
    return objectOf(body.structured_output)
  } catch {
    throw new Ungrounded('shape')
  }
}

function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function title(value: unknown): string {
  const words = text(value, MAX_TITLE)
  if (!words) throw new Ungrounded('shape')
  return words
}
