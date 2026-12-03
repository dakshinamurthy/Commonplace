import { getDb } from './db'
import { orStorageFull, type StorageFull } from './errors'
import { prepareNoteFields } from './noteFields'
import { type Attachment, type Draft, type Note, type NoteEdits, sourceOf } from './types'

export type KeepResult =
  | { ok: true; noteId: string }
  | { ok: false; reason: 'missing' | 'invalid'; message: string }
  | StorageFull

export type SaveResult = { ok: true } | StorageFull

// Stores a new draft and its image together, so a draft never points at a missing image; a link
// draft has no image. When the browser is full, nothing is stored and the result says so (R-005).
export async function saveDraft(draft: Draft, attachment?: Attachment): Promise<SaveResult> {
  return orStorageFull(async () => {
    const tx = (await getDb()).transaction(['drafts', 'attachments'], 'readwrite')
    const writes = [tx.objectStore('drafts').put(draft), ...(attachment ? [tx.objectStore('attachments').put(attachment)] : [])]
    await Promise.all([...writes, tx.done])
    return { ok: true as const }
  })
}

// Newest first, the order the Inbox lists them in.
export async function listDrafts(): Promise<Draft[]> {
  const drafts = await (await getDb()).getAll('drafts')
  return drafts.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
}

// Keep: the draft becomes a note and stops being a draft in one transaction (M-10), so two tabs
// pressing Keep produce one note, and a failure leaves the draft untouched. A full browser is
// returned as `storage-full` (D-23); the draft stays for the user to keep after making room.
export async function keepDraft(id: string, edits: NoteEdits): Promise<KeepResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  return orStorageFull(() => keepPrepared(id, prepared.fields))
}

async function keepPrepared(id: string, fields: NoteEdits): Promise<KeepResult> {
  const tx = (await getDb()).transaction(['drafts', 'notes', 'attachments'], 'readwrite')
  const draft = await tx.objectStore('drafts').get(id)
  // A screenshot draft whose image is gone is as missing as the draft; a link draft has no image.
  const imageMissing = draft?.attachmentId !== undefined && !(await tx.objectStore('attachments').get(draft.attachmentId))
  if (!draft || imageMissing) {
    await tx.done
    return { ok: false, reason: 'missing', message: 'This draft no longer exists.' }
  }

  const note: Note = {
    ...fields,
    id: crypto.randomUUID(),
    source: sourceOf(draft),
    ...(draft.attachmentId !== undefined && { attachmentId: draft.attachmentId }),
    capturedAt: draft.capturedAt,
    updatedAt: new Date().toISOString(),
  }
  await Promise.all([tx.objectStore('notes').put(note), tx.objectStore('drafts').delete(id), tx.done])
  return { ok: true, noteId: note.id }
}

// Discard: the draft and its image go together, in one transaction.
export async function discardDraft(id: string): Promise<void> {
  const tx = (await getDb()).transaction(['drafts', 'attachments'], 'readwrite')
  const draft = await tx.objectStore('drafts').get(id)
  if (draft) {
    const image = draft.attachmentId === undefined ? [] : [tx.objectStore('attachments').delete(draft.attachmentId)]
    await Promise.all([tx.objectStore('drafts').delete(id), ...image])
  }
  await tx.done
}

// What a background job may write into a draft: the OCR result, or a link's fetched title.
export type DraftOcrFields = Pick<Draft, 'ocrText' | 'urls' | 'ocrStatus' | 'title' | 'fetchStatus'>

// Writes an OCR or fetch result into a draft only if the draft still exists, reading and writing in one
// transaction (M-10). Without that, a result arriving after Discard would bring the draft back.
export async function updateDraftIfExists(id: string, fields: Partial<DraftOcrFields>): Promise<boolean> {
  const tx = (await getDb()).transaction('drafts', 'readwrite')
  const draft = await tx.store.get(id)
  if (!draft) {
    await tx.done
    return false
  }
  await Promise.all([tx.store.put({ ...draft, ...fields }), tx.done])
  return true
}
