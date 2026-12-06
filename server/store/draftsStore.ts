import { blobValue } from '@duckdb/node-api'
import type { Row, Store, Tx } from './database.ts'
import { type Note, type NoteEdits, writeNote } from './notesStore.ts'
import { isoOf } from './schema.ts'

export type Draft = {
  id: string
  source: 'screenshot' | 'link'
  attachmentId?: string
  title?: string
  fetchStatus?: 'pending' | 'done' | 'failed'
  ocrText: string
  urls: string[]
  ocrStatus: 'pending' | 'done' | 'failed'
  capturedAt: string
  read: boolean
  tags?: string[] // Claude's for a screenshot (classifyAnswer.ts), or what an imported item arrived with (instagram-import D-5)
  classification?: Classification // screenshots only; written by the classify queue (D-3)
  prompts?: string[] // a prompt set's prompts, as found in the text
}
export type Classification = 'waiting' | 'classifying' | 'content' | 'recipe' | 'prompt-set' | 'not-classified'
export type DraftFields = Partial<Pick<Draft, 'ocrText' | 'urls' | 'ocrStatus' | 'title' | 'fetchStatus' | 'tags'>>
export type Attachment = { id: string; mime: string; data: Uint8Array }

const DRAFT_MISSING = { ok: false as const, reason: 'missing' as const, message: 'This draft no longer exists.' }

const SELECT_DRAFTS = `SELECT id, source, attachment_id, title, fetch_status, ocr_text, ocr_status, urls, read, tags, classification, prompts,
  ${isoOf('captured_at')} AS captured_at FROM draft`

function draftOf(row: Row): Draft {
  return {
    id: String(row.id),
    source: row.source as Draft['source'],
    ...(row.attachment_id !== null && { attachmentId: String(row.attachment_id) }),
    ...(row.title !== null && { title: String(row.title) }),
    ...(row.fetch_status !== null && { fetchStatus: row.fetch_status as Draft['fetchStatus'] }),
    ocrText: String(row.ocr_text),
    urls: row.urls as string[],
    ocrStatus: row.ocr_status as Draft['ocrStatus'],
    capturedAt: String(row.captured_at),
    read: row.read === true,
    tags: (row.tags as string[] | null) ?? [], // NULL (an old or untagged draft) reads as no tags
    ...(row.classification !== null && { classification: row.classification as Classification }),
    ...(row.prompts !== null && { prompts: row.prompts as string[] }),
  }
}

async function readDraft(tx: Tx, id: string): Promise<Draft | undefined> {
  const row = await tx.first(`${SELECT_DRAFTS} WHERE id = $1`, [id])
  return row ? draftOf(row) : undefined
}

export function readDraftById(store: Store, id: string): Promise<Draft | undefined> {
  return store.transaction((tx) => readDraft(tx, id))
}

export async function writeDraft(tx: Tx, draft: Draft): Promise<void> {
  await tx.run(`INSERT OR REPLACE INTO draft (id, source, attachment_id, title, fetch_status, ocr_text, ocr_status, urls, captured_at, read, tags, classification, prompts)
    VALUES ($1, $2, $3, $4, $5, $6, $7, from_json($8, '["VARCHAR"]'), $9::TIMESTAMPTZ, $10, from_json($11, '["VARCHAR"]'), $12, from_json($13, '["VARCHAR"]'))`, [
    draft.id, draft.source, draft.attachmentId ?? null, draft.title ?? null, draft.fetchStatus ?? null,
    draft.ocrText, draft.ocrStatus, JSON.stringify(draft.urls), draft.capturedAt, draft.read,
    draft.tags ? JSON.stringify(draft.tags) : null, draft.classification ?? null, draft.prompts ? JSON.stringify(draft.prompts) : null,
  ])
}

export async function writeAttachment(tx: Tx, attachment: Attachment): Promise<void> {
  await tx.run('INSERT OR REPLACE INTO attachment VALUES ($1, $2, $3)', [attachment.id, attachment.mime, blobValue(attachment.data)])
}

// A draft and its image are stored together, so a draft never points at a missing image. A new
// draft arrives unread (DoD-1), whatever the caller sent.
export function saveDraft(store: Store, draft: Omit<Draft, 'read'>, attachment?: Attachment) {
  return store.transaction(async (tx) => {
    await writeDraft(tx, { ...draft, read: false })
    if (attachment) await writeAttachment(tx, attachment)
    return { ok: true as const }
  })
}

export function listDrafts(store: Store): Promise<Draft[]> {
  return store.transaction(async (tx) => (await tx.rows(`${SELECT_DRAFTS} ORDER BY captured_at DESC`)).map(draftOf))
}

// Keep: the draft becomes a note and stops being a draft in one transaction (M-10). Keep as prompts
// (`asPrompts`) also keeps the prompts the classifier found (D-23).
export function keepDraft(store: Store, id: string, fields: NoteEdits, asPrompts = false) {
  return store.transaction(async (tx) => {
    const draft = await readDraft(tx, id)
    const imageMissing = draft?.attachmentId !== undefined && !(await tx.first('SELECT 1 FROM attachment WHERE id = $1', [draft.attachmentId]))
    if (!draft || imageMissing) return DRAFT_MISSING
    const noteId = crypto.randomUUID()
    const { attachmentId, source, capturedAt } = draft
    // The kept note starts unread (DoD-1); opening it, as Keep does next, marks it read. Its
    // classification and prompts come from the draft's columns, after `fields`, so a request cannot set them (D-31).
    const classification = settledClassification(draft.classification)
    const prompts = asPrompts ? draft.prompts : undefined
    await writeNote(tx, { ...fields, id: noteId, source, ...(attachmentId && { attachmentId }), capturedAt, updatedAt: new Date().toISOString(), read: false, classification, prompts })
    await tx.run('DELETE FROM draft WHERE id = $1', [id])
    return { ok: true as const, noteId }
  })
}

// A draft still waiting or classifying is kept with no classification (D-12).
function settledClassification(value: Classification | undefined): Note['classification'] {
  return value === 'waiting' || value === 'classifying' ? undefined : value
}

// Discard: the draft and its image go together.
export function discardDraft(store: Store, id: string): Promise<void> {
  return store.transaction(async (tx) => {
    const draft = await readDraft(tx, id)
    if (!draft) return
    await dropDraft(tx, id, draft.attachmentId)
  })
}

// Deletes a draft that ends without a note (Discard, Ignored) and its image. A folder file it came
// from keeps its path with no note, so Sync never reads that file again (D-17, D-5).
export async function dropDraft(tx: Tx, id: string, attachmentId: string | undefined): Promise<void> {
  if (attachmentId) await tx.run('DELETE FROM attachment WHERE id = $1', [attachmentId])
  await tx.run('DELETE FROM draft WHERE id = $1', [id])
  await tx.run('UPDATE folder_file SET note_id = NULL WHERE note_id = $1', [id])
}

// Writes an OCR or fetch result only if the draft still exists, so a late result cannot revive it.
export function updateDraftIfExists(store: Store, id: string, fields: DraftFields): Promise<boolean> {
  return store.transaction(async (tx) => {
    const draft = await readDraft(tx, id)
    if (!draft) return false
    await writeDraft(tx, { ...draft, ...fields })
    return true
  })
}

export function setDraftRead(store: Store, id: string, read: boolean): Promise<boolean> {
  return store.transaction(async (tx) => {
    if (!(await readDraft(tx, id))) return false
    await tx.run('UPDATE draft SET read = $2 WHERE id = $1', [id, read])
    return true
  })
}

export function readAttachment(store: Store, id: string): Promise<{ mime: string; data: Uint8Array } | undefined> {
  return store.transaction(async (tx) => {
    const row = await tx.first('SELECT mime FROM attachment WHERE id = $1', [id])
    const data = await tx.bytes('SELECT data FROM attachment WHERE id = $1', [id])
    return row && data ? { mime: String(row.mime), data } : undefined
  })
}
