import { randomUUID } from 'node:crypto'
import { listValue } from '@duckdb/node-api'
import type { Row, Store } from '../store/database.ts'
import { isoOf } from '../store/schema.ts'
import { RequestError } from '../store/requestError.ts'
import type { Course, Deck } from './grounding.ts'
import type { Kind, Level } from './prompts.ts'

// Saved courses and decks (DoD 6): the Library. A row is written `generating` when the user asks,
// then `ready` with its content or `failed` with a fixed reason. Progress is the user's own:
// a status, the lessons or cards done, and where they are.

export type Progress = 'to start' | 'in progress' | 'completed'
export type State = 'generating' | 'ready' | 'failed'
export type Failure = 'not-found' | 'ungrounded' | 'claude' | 'interrupted'

export type LearningSummary = {
  id: string
  kind: Kind
  topic: string
  title: string
  level: Level
  state: State
  failure?: Failure
  status: Progress
  tags: string[]
  steps: number // lessons or cards, once ready
  done: number[]
  position: number
  createdAt: string
}
export type SourceRef = { id: string; title: string; source: string }
export type Learning = LearningSummary & { content?: Course | Deck; sources: SourceRef[] }

const COLUMNS = `id, kind, topic, title, level, state, failure, status, content, note_ids, tags, done, position, ${isoOf('created_at')} AS created_at`

export async function createLearning(store: Store, kind: Kind, topic: string, level: Level): Promise<LearningSummary> {
  const id = randomUUID()
  await store.transaction((tx) =>
    tx.run(`INSERT INTO learning (id, kind, topic, title, level, state, status, created_at) VALUES ($1, $2, $3, $3, $4, 'generating', 'to start', now())`, [id, kind, topic, level]),
  )
  return (await readSummary(store, id))!
}

export function finishLearning(store: Store, id: string, content: Course | Deck, noteIds: string[]): Promise<void> {
  return store.transaction((tx) =>
    tx.run(`UPDATE learning SET state = 'ready', title = $2, content = $3, note_ids = $4 WHERE id = $1`, [id, content.title, JSON.stringify(content), JSON.stringify(noteIds)]),
  )
}

export function failLearning(store: Store, id: string, failure: Failure): Promise<void> {
  return store.transaction((tx) => tx.run(`UPDATE learning SET state = 'failed', failure = $2 WHERE id = $1`, [id, failure]))
}

// A store that stopped mid-generation left rows `generating` that no run will finish.
export function failInterrupted(store: Store): Promise<void> {
  return store.transaction((tx) => tx.run(`UPDATE learning SET state = 'failed', failure = 'interrupted' WHERE state = 'generating'`))
}

export async function listLearning(store: Store): Promise<LearningSummary[]> {
  const rows = await store.transaction((tx) => tx.rows(`SELECT ${COLUMNS} FROM learning ORDER BY created_at DESC`))
  return rows.map(summaryOf)
}

async function readSummary(store: Store, id: string): Promise<LearningSummary | undefined> {
  const row = await store.transaction((tx) => tx.first(`SELECT ${COLUMNS} FROM learning WHERE id = $1`, [id]))
  return row && summaryOf(row)
}

// One course or deck with its content and the notes it was built from (DoD 1: Sources on demand).
// A note deleted since keeps its place in the list, named as deleted.
export async function readLearning(store: Store, id: string): Promise<Learning | undefined> {
  return store.transaction(async (tx) => {
    const row = await tx.first(`SELECT ${COLUMNS} FROM learning WHERE id = $1`, [id])
    if (!row) return undefined
    const ids = JSON.parse(String(row.note_ids)) as string[]
    const found = ids.length ? await tx.rows(`SELECT id, title, source FROM note WHERE list_contains($1, id)`, [listValue(ids)]) : []
    const byId = new Map(found.map((note) => [String(note.id), note]))
    const sources = ids.map((noteId) => ({ id: noteId, title: String(byId.get(noteId)?.title ?? 'Deleted note'), source: String(byId.get(noteId)?.source ?? 'deleted') }))
    return { ...summaryOf(row), content: row.content ? (JSON.parse(String(row.content)) as Course | Deck) : undefined, sources }
  })
}

export type LearningEdits = { status?: Progress; tags?: string[]; done?: number[]; position?: number }

export async function updateLearning(store: Store, id: string, edits: LearningEdits): Promise<LearningSummary> {
  await store.transaction(async (tx) => {
    if (!(await tx.first('SELECT 1 FROM learning WHERE id = $1', [id]))) throw new RequestError(404, 'No such course or deck.')
    if (edits.status) await tx.run('UPDATE learning SET status = $2 WHERE id = $1', [id, edits.status])
    if (edits.tags) await tx.run('UPDATE learning SET tags = $2 WHERE id = $1', [id, JSON.stringify(edits.tags)])
    if (edits.done) await tx.run('UPDATE learning SET done = $2 WHERE id = $1', [id, JSON.stringify(edits.done)])
    if (edits.position !== undefined) await tx.run('UPDATE learning SET position = $2 WHERE id = $1', [id, edits.position])
  })
  return (await readSummary(store, id))!
}

export async function deleteLearning(store: Store, id: string): Promise<{ ok: true }> {
  await store.transaction((tx) => tx.run('DELETE FROM learning WHERE id = $1', [id]))
  return { ok: true }
}

function summaryOf(row: Row): LearningSummary {
  const content = row.content ? (JSON.parse(String(row.content)) as Partial<Course & Deck>) : undefined
  return {
    id: String(row.id),
    kind: row.kind as Kind,
    topic: String(row.topic),
    title: String(row.title),
    level: row.level as Level,
    state: row.state as State,
    ...(row.failure ? { failure: row.failure as Failure } : {}),
    status: row.status as Progress,
    tags: JSON.parse(String(row.tags)) as string[],
    steps: content?.lessons?.length ?? content?.cards?.length ?? 0,
    done: JSON.parse(String(row.done)) as number[],
    position: Number(row.position),
    createdAt: String(row.created_at),
  }
}

