import { getDb } from './db'
import { prepareNoteFields } from './noteFields'
import type { Attachment, Draft, Note, NoteEdits } from './types'

export type KeepResult = { ok: true; noteId: string } | { ok: false; reason: 'missing' | 'invalid'; message: string }

// Stores a new draft and its image together, so a draft never points at a missing image.
export async function saveDraft(draft: Draft, attachment: Attachment): Promise<void> {
  const tx = (await getDb()).transaction(['drafts', 'attachments'], 'readwrite')
  await Promise.all([tx.objectStore('drafts').put(draft), tx.objectStore('attachments').put(attachment), tx.done])
}

// Newest first, the order the Inbox lists them in.
export async function listDrafts(): Promise<Draft[]> {
  const drafts = await (await getDb()).getAll('drafts')
  return drafts.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
}

// Keep: the draft becomes a note and stops being a draft in one transaction (M-10), so two tabs
// pressing Keep produce one note, and a failure leaves the draft untouched.
export async function keepDraft(id: string, edits: NoteEdits): Promise<KeepResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }

  const tx = (await getDb()).transaction(['drafts', 'notes', 'attachments'], 'readwrite')
  const draft = await tx.objectStore('drafts').get(id)
  const image = draft && (await tx.objectStore('attachments').get(draft.attachmentId))
  if (!draft || !image) {
    await tx.done
    return { ok: false, reason: 'missing', message: 'This draft no longer exists.' }
  }

  const note: Note = {
    ...prepared.fields,
    id: crypto.randomUUID(),
    attachmentId: draft.attachmentId,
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
    await Promise.all([tx.objectStore('drafts').delete(id), tx.objectStore('attachments').delete(draft.attachmentId)])
  }
  await tx.done
}

export type DraftOcrFields = Pick<Draft, 'ocrText' | 'urls' | 'ocrStatus'>

// Writes the OCR result into a draft only if the draft still exists, reading and writing in one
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
