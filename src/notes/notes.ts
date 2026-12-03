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

// The stored image, read as bytes; a 404 means the image is gone, which is not an error.
export async function getAttachment(id: string): Promise<Attachment | undefined> {
  const response = await fetch(`/api/store/attachments${idPath(id)}`)
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`The store answered ${response.status} for an image.`)
  const data = await response.blob()
  return { id, data, mime: data.type as Attachment['mime'] }
}

export async function countNotes(): Promise<number> {
  return (await store<{ count: number }>('GET', '/notes/count')).count
}

// Saves an edited note. The caps and the URL check are the ones Keep applies (M-12), and nothing is
// written when one fails. The store reads and writes in one transaction, so an edit cannot revive
// a note deleted in another tab. The image and `capturedAt` stay as they were.
export async function updateNote(id: string, edits: NoteEdits): Promise<UpdateResult> {
  const prepared = prepareNoteFields(edits)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  return orStorageFull(() => store<UpdateResult>('PUT', `/notes${idPath(id)}`, { fields: prepared.fields }))
}

// Takes one URL off a note, keeping the rest in order (a wrong or unwanted link OCR picked up).
export function removeUrl(id: string, url: string): Promise<UpdateResult> {
  return store<UpdateResult>('POST', `/notes${idPath(id)}/remove-url`, { url })
}
