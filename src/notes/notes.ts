import { getDb } from './db'
import { orStorageFull, type StorageFull } from './errors'
import { prepareNoteFields } from './noteFields'
import type { Attachment, Note, NoteEdits } from './types'

export type UpdateResult =
  | { ok: true; note: Note }
  | { ok: false; reason: 'missing' | 'invalid'; message: string }
  | StorageFull

export async function getNote(id: string): Promise<Note | undefined> {
  return (await getDb()).get('notes', id)
}

// Every kept note, the most recently captured first (the order the Notes tab lists them in).
export async function listNotes(): Promise<Note[]> {
  const notes = await (await getDb()).getAll('notes')
  return notes.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
}

export async function getAttachment(id: string): Promise<Attachment | undefined> {
  return (await getDb()).get('attachments', id)
}

export async function countNotes(): Promise<number> {
  return (await getDb()).count('notes')
}

// Saves an edited note. The caps and the URL check are the ones Keep applies (M-12), and nothing is
// written when one fails. Read and write share one transaction so an edit cannot revive a note
// that was deleted in another tab. The image and `capturedAt` stay as they were.
export async function updateNote(id: string, edits: NoteEdits): Promise<UpdateResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  return orStorageFull(() => updatePrepared(id, prepared.fields))
}

function updatePrepared(id: string, fields: NoteEdits): Promise<UpdateResult> {
  return rewriteNote(id, (note) => ({ ...note, ...fields }))
}

// Takes one URL off a note, keeping the rest in order (a wrong or unwanted link OCR picked up).
export function removeUrl(id: string, url: string): Promise<UpdateResult> {
  return rewriteNote(id, (note) => ({ ...note, urls: note.urls.filter((kept) => kept !== url) }))
}

// Reads a note, changes it and writes it back in one transaction, so the change cannot revive a
// note that was deleted in another tab. `updatedAt` is set; the image and `capturedAt` stay.
export async function rewriteNote(id: string, change: (note: Note) => Note): Promise<UpdateResult> {
  const tx = (await getDb()).transaction('notes', 'readwrite')
  const note = await tx.store.get(id)
  if (!note) {
    await tx.done
    return { ok: false, reason: 'missing', message: 'This note no longer exists.' }
  }

  const updated: Note = { ...change(note), updatedAt: new Date().toISOString() }
  await Promise.all([tx.store.put(updated), tx.done])
  return { ok: true, note: updated }
}
