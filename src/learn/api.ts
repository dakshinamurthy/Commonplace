import { idPath, store } from '../notes/api'

// Ask and Learn over the whole collection, and the Library of saved courses and decks
// (ask-collection spike). The shapes mirror server/learn; the store server shares no code with
// the app (docs/architecture.md), so they are written twice.

export type Kind = 'course' | 'deck'
export type Level = 'beginner' | 'intermediate' | 'advanced'
export type Progress = 'to start' | 'in progress' | 'completed'
export const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced']
export const PROGRESS: Progress[] = ['to start', 'in progress', 'completed']

export type Claim = { text: string; notes: string[] }
export type SourceRef = { id: string; title: string; source: string }
export type Lesson = { title: string; body: Claim[]; quiz: { question: string; options: string[]; answer: number; notes: string[] } }
export type Card = { concept: string; heading: string; scenario: Claim[]; takeaway: Claim[] }
export type Course = { title: string; lessons: Lesson[] }
export type Deck = { title: string; cards: Card[] }

export type LearningSummary = {
  id: string
  kind: Kind
  topic: string
  title: string
  level: Level
  state: 'generating' | 'ready' | 'failed'
  failure?: 'not-found' | 'ungrounded' | 'claude' | 'interrupted'
  status: Progress
  tags: string[]
  steps: number
  done: number[]
  position: number
  createdAt: string
}
export type Learning = LearningSummary & { content?: Course | Deck; sources: SourceRef[] }

export type AskResult = { kind: 'answered'; sentences: Claim[]; sources: SourceRef[] } | { kind: 'no-match' }
export type Started = LearningSummary | { kind: 'no-match' }

export const askCollection = (question: string) => store<AskResult>('POST', '/ask', { question })
export const listLearning = () => store<LearningSummary[]>('GET', '/learning')
export const readLearning = (id: string) => store<Learning | null>('GET', `/learning${idPath(id)}`)
export const startLearning = (kind: Kind, topic: string, level: Level) => store<Started>('POST', '/learning', { kind, topic, level })
export const deleteLearning = (id: string) => store<{ ok: true }>('DELETE', `/learning${idPath(id)}`)

export type LearningEdits = { status?: Progress; tags?: string[]; done?: number[]; position?: number }
export const updateLearning = (id: string, edits: LearningEdits) => store<LearningSummary>('PATCH', `/learning${idPath(id)}`, edits)

// What a failed course or deck says on its card.
export function failureMessage(failure: LearningSummary['failure']): string {
  if (failure === 'not-found') return 'Your notes don’t cover this topic well enough. No results found.'
  if (failure === 'ungrounded') return 'Claude wrote things your notes don’t say, so nothing was kept.'
  if (failure === 'interrupted') return 'Commonplace stopped before this was finished.'
  return 'Claude couldn’t write this. Try again.'
}
