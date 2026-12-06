import { type Row, type Store, type Tx } from './database.ts'
import { isoOf } from './schema.ts'

// The shapes the app sends and receives; they match src/notes/types.ts.
export type Note = {
  id: string
  title: string
  text: string
  tags: string[]
  urls: string[]
  source: 'screenshot' | 'link' | 'markdown'
  attachmentId?: string
  capturedAt: string
  updatedAt: string
  read: boolean
  classification?: 'content' | 'recipe' | 'prompt-set' | 'not-classified' // a kept screenshot's (D-3)
  prompts?: string[] // only when kept as prompts (D-23)
}
export type NoteEdits = Pick<Note, 'title' | 'text' | 'tags' | 'urls'>
export type Missing = { ok: false; reason: 'missing'; message: string }

export const NOTE_MISSING: Missing = { ok: false, reason: 'missing', message: 'This note no longer exists.' }

// One note per row, its URLs and tags gathered back into lists in the order they were saved.
const SELECT_NOTES = `
SELECT n.id, n.title, n.body, n.source, n.attachment_id, n.read, n.classification, n.prompts,
  ${isoOf('n.captured_at')} AS captured_at, ${isoOf('n.updated_at')} AS updated_at,
  coalesce((SELECT list(href ORDER BY position) FROM note_url WHERE note_id = n.id), []) AS urls,
  coalesce((SELECT list(tag ORDER BY position) FROM note_tag WHERE note_id = n.id), []) AS tags
FROM note n`

// Lists travel as JSON text in $1: an empty list has no element type DuckDB can bind. Each item
// comes with its 1-based position, so URLs and tags read back in the order they were saved.
const ITEMS = `(SELECT unnest(l) AS item, generate_subscripts(l, 1) AS position FROM (SELECT from_json($1, '["VARCHAR"]') AS l))`

function noteOf(row: Row): Note {
  return {
    id: String(row.id),
    title: String(row.title),
    text: String(row.body),
    tags: row.tags as string[],
    urls: row.urls as string[],
    source: row.source as Note['source'],
    ...(row.attachment_id !== null && { attachmentId: String(row.attachment_id) }),
    capturedAt: String(row.captured_at),
    updatedAt: String(row.updated_at),
    read: row.read === true,
    ...(row.classification !== null && { classification: row.classification as Note['classification'] }),
    ...(row.prompts !== null && { prompts: row.prompts as string[] }),
  }
}

export async function readNote(tx: Tx, id: string): Promise<Note | undefined> {
  const row = await tx.first(`${SELECT_NOTES} WHERE n.id = $1`, [id])
  return row ? noteOf(row) : undefined
}

export function readNoteById(store: Store, id: string): Promise<Note | undefined> {
  return store.transaction((tx) => readNote(tx, id))
}

export function listNotes(store: Store): Promise<Note[]> {
  return store.transaction(async (tx) => (await tx.rows(`${SELECT_NOTES} ORDER BY n.captured_at DESC`)).map(noteOf))
}

export function countNotes(store: Store): Promise<number> {
  return store.transaction(async (tx) => Number((await tx.first('SELECT count(*) AS n FROM note'))?.n ?? 0))
}

// Writes a whole note: the node, then its URL and tag edges, replaced in saved order.
export async function writeNote(tx: Tx, note: Note): Promise<void> {
  await tx.run(
    `INSERT OR REPLACE INTO note (id, title, body, source, attachment_id, captured_at, updated_at, read, classification, prompts)
     VALUES ($1, $2, $3, $4, $5, $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, $8, $9, from_json($10, '["VARCHAR"]'))`,
    [note.id, note.title, note.text, note.source, note.attachmentId ?? null, note.capturedAt, note.updatedAt, note.read, note.classification ?? null, note.prompts ? JSON.stringify(note.prompts) : null],
  )
  await writeEdges(tx, note)
}

async function writeEdges(tx: Tx, note: Note): Promise<void> {
  await tx.run('DELETE FROM note_url WHERE note_id = $1', [note.id])
  await tx.run('DELETE FROM note_tag WHERE note_id = $1', [note.id])
  if (note.urls.length > 0) {
    const urls = JSON.stringify(note.urls)
    await tx.run(`INSERT OR IGNORE INTO url SELECT item, coalesce(regexp_extract(item, '^https?://([^/:?#]+)', 1), '') FROM ${ITEMS}`, [urls])
    await tx.run(`INSERT INTO note_url SELECT $2, item, position FROM ${ITEMS}`, [urls, note.id])
  }
  if (note.tags.length > 0) {
    const tags = JSON.stringify(note.tags)
    await tx.run(`INSERT OR IGNORE INTO tag SELECT item FROM ${ITEMS}`, [tags])
    await tx.run(`INSERT INTO note_tag SELECT $2, item, position FROM ${ITEMS}`, [tags, note.id])
  }
}

// Reads, changes and writes one note in a transaction, so a change cannot revive a deleted note.
export function rewriteNote(store: Store, id: string, change: (note: Note) => Note) {
  return store.transaction(async (tx) => {
    const note = await readNote(tx, id)
    if (!note) return NOTE_MISSING
    const updated: Note = { ...change(note), id, updatedAt: new Date().toISOString() }
    await writeNote(tx, updated)
    return { ok: true as const, note: updated }
  })
}

export function updateNote(store: Store, id: string, fields: Partial<NoteEdits>) {
  return rewriteNote(store, id, (note) => ({ ...note, ...fields }))
}

export function removeUrl(store: Store, id: string, url: string) {
  return rewriteNote(store, id, (note) => ({ ...note, urls: note.urls.filter((kept) => kept !== url) }))
}

// Read and unread change nothing else about the note, not even `updatedAt`.
export function setNoteRead(store: Store, id: string, read: boolean) {
  return store.transaction(async (tx) => {
    if (!(await readNote(tx, id))) return NOTE_MISSING
    await tx.run('UPDATE note SET read = $2 WHERE id = $1', [id, read])
    return { ok: true as const }
  })
}

// A note goes with its screenshot and every edge touching it. URL and tag nodes stay: other notes
// may share them.
export function deleteNote(store: Store, id: string) {
  return store.transaction(async (tx) => {
    const note = await readNote(tx, id)
    if (!note) return NOTE_MISSING
    await tx.run('DELETE FROM note_link WHERE from_id = $1 OR to_id = $1', [id])
    await tx.run('DELETE FROM note_url WHERE note_id = $1', [id])
    await tx.run('DELETE FROM note_tag WHERE note_id = $1', [id])
    await tx.run('DELETE FROM note WHERE id = $1', [id])
    if (note.attachmentId) await tx.run('DELETE FROM attachment WHERE id = $1', [note.attachmentId])
    return { ok: true as const }
  })
}
