import { base64Of, idPath, store } from './api'
import { orStorageFull, type StorageFull } from './errors'
import { prepareNoteFields } from './noteFields'
import type { Attachment, Classification, Draft, NoteEdits } from './types'

export type KeepResult =
  | { ok: true; noteId: string }
  | { ok: false; reason: 'missing' | 'invalid'; message: string }
  | StorageFull

export type SaveResult = { ok: true } | StorageFull

// Stores a new draft and its image together, so a draft never points at a missing image; a link
// draft has no image.
export async function saveDraft(draft: Draft, attachment?: Attachment): Promise<SaveResult> {
  const image = attachment && { id: attachment.id, mime: attachment.mime, base64: await base64Of(attachment.data) }
  return orStorageFull(() => store<SaveResult>('POST', '/drafts', { draft: { ...draft, source: draft.source ?? 'screenshot' }, attachment: image }))
}

export async function setDraftRead(id: string, read: boolean): Promise<void> {
  await store('POST', `/drafts${idPath(id)}/read`, { read })
}

// Newest first, the order the Inbox lists them in.
export function listDrafts(): Promise<Draft[]> {
  return store<Draft[]>('GET', '/drafts')
}

// Keep: the draft becomes a note and stops being a draft in one store transaction (M-10), so two
// tabs pressing Keep produce one note, and a failure leaves the draft untouched. `asPrompts` asks the
// store to keep the draft's prompts too; the store copies them from the draft, never from here (D-31).
export async function keepDraft(id: string, edits: NoteEdits, asPrompts = false): Promise<KeepResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  return orStorageFull(() => store<KeepResult>('POST', `/drafts${idPath(id)}/keep`, { fields: prepared.fields, asPrompts }))
}

// Discard: the draft and its image go together.
export async function discardDraft(id: string): Promise<void> {
  await store('DELETE', `/drafts${idPath(id)}`)
}

// What a background job may write into a draft: the OCR result, or a link's fetched title.
export type DraftOcrFields = Pick<Draft, 'ocrText' | 'urls' | 'ocrStatus' | 'title' | 'fetchStatus'>

// Writes an OCR or fetch result into a draft only if the draft still exists (M-10). Without that,
// a result arriving after Discard would bring the draft back.
export async function updateDraftIfExists(id: string, fields: Partial<DraftOcrFields>): Promise<boolean> {
  return (await store<{ updated: boolean }>('PATCH', `/drafts${idPath(id)}`, { fields })).updated
}

export type ImportDraftsResult = { ok: true; added: number; skipped: number } | StorageFull

// Saves a batch of link drafts in one store transaction (instagram-import D-3). The store skips
// links already in a draft or note, so the counts say what was new.
export function importDrafts(drafts: Draft[]): Promise<ImportDraftsResult> {
  return orStorageFull(() => store<ImportDraftsResult>('POST', '/drafts/import', { drafts }))
}

// Queues the draft for Claude to classify from its stored text (D-9, D-31); the store writes the
// type, title and tags into the draft later. `full` means the queue had no room.
export type ClassifyStarted = { classification: Classification | null; full?: true }
export function classifyDraft(id: string): Promise<ClassifyStarted> {
  return store<ClassifyStarted>('POST', `/drafts${idPath(id)}/classify`, {})
}

// Retry (R-007): the store classifies only its stored text (D-31), so the Text as the reviewer left
// it is saved first. Nothing more is asked of a draft that is gone.
export async function retryClassifying(id: string, text: string): Promise<ClassifyStarted | undefined> {
  if (!(await updateDraftIfExists(id, { ocrText: text }))) return undefined
  return classifyDraft(id)
}

// Each draft's classification and nothing else, for polling while one is busy (D-35). `ignored` is
// a draft Claude found unsafe and the store dropped (D-16).
export type ClassificationRead = Classification | null | 'ignored' | 'missing'
export function readClassifications(ids: string[]): Promise<Record<string, ClassificationRead>> {
  return store<Record<string, ClassificationRead>>('GET', `/drafts/classification?ids=${ids.map(encodeURIComponent).join(',')}`)
}
