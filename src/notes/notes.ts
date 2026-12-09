import { fetchLocal } from '../net/fetchLocal'
import { idPath, store } from './api'
import { orStorageFull, type StorageFull } from './errors'
import { prepareNoteFields } from './noteFields'
import type { Attachment, Note, NoteEdits } from './types'

export type UpdateResult =
  | { ok: true; note: Note }
  | { ok: false; reason: 'missing' | 'invalid'; message: string }
  | StorageFull

export async function getNote(id: string): Promise<Note | undefined> {
  return (await store<Note | null>('GET', `/notes${idPath(id)}`)) ?? undefined
}

// Every kept note, the most recently captured first (the order the Notes tab lists them in).
export function listNotes(): Promise<Note[]> {
  return store<Note[]>('GET', '/notes')
}

// The full text of every converted PDF note; the list carries only their first characters (design D-4).
export function listPdfTexts(): Promise<Array<{ id: string; text: string }>> {
  return store<Array<{ id: string; text: string }>>('GET', '/notes/pdf-text')
}

// The stored image, read as bytes; a 404 means the image is gone, which is not an error.
export async function getAttachment(id: string): Promise<Attachment | undefined> {
  const response = await fetchLocal(`/api/store/attachments${idPath(id)}`)
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`The store answered ${response.status} for an image.`)
  const data = await response.blob()
  return { id, data, mime: data.type as Attachment['mime'] }
}

export async function countNotes(): Promise<number> {
  return (await store<{ count: number }>('GET', '/notes/count')).count
}

// Saves an edited note. The caps and the URL check are the ones Keep applies (M-12), and nothing is
// written when one fails. Only the `changed` fields are sent; the store applies them to the note as
// it is now, in one transaction. Sending the whole note would let two quick edits race: the second
// save, built before the first one's answer, would write the first field back to its old value.
export async function updateNote(id: string, edits: NoteEdits, changed: Array<keyof NoteEdits>): Promise<UpdateResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  const fields = Object.fromEntries(changed.map((key) => [key, prepared.fields[key]]))
  return orStorageFull(() => store<UpdateResult>('PUT', `/notes${idPath(id)}`, { fields }))
}

// Read and unread: opening a note marks it read; the user can mark it unread again (DoD-2, DoD-3).
export async function setNoteRead(id: string, read: boolean): Promise<void> {
  await store('POST', `/notes${idPath(id)}/read`, { read })
}

// Takes one URL off a note, keeping the rest in order (a wrong or unwanted link OCR picked up).
export function removeUrl(id: string, url: string): Promise<UpdateResult> {
  return store<UpdateResult>('POST', `/notes${idPath(id)}/remove-url`, { url })
}
