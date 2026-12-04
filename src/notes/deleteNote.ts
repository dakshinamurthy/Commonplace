import { idPath, store } from './api'

export type DeleteNoteResult = { ok: true } | { ok: false; reason: 'missing'; message: string }

// Deletes one note with its screenshot and every link to or from it, in one store transaction.
export function deleteNote(id: string): Promise<DeleteNoteResult> {
  return store<DeleteNoteResult>('DELETE', `/notes${idPath(id)}`)
}
