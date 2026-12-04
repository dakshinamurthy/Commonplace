import { idPath, store } from './api'
import { orStorageFull, type StorageFull } from './errors'
import type { Note } from './types'

export type AddLinkResult = { ok: true } | { ok: false; reason: 'missing' | 'invalid'; message: string } | StorageFull

// Saves "from links to" with the reason it was suggested. The link is the only copy: the target's
// backlink is read back from it (D-10). The store checks both notes in the same transaction.
export function addLink(fromId: string, toId: string, reason: string): Promise<AddLinkResult> {
  if (fromId === toId) return Promise.resolve({ ok: false, reason: 'invalid', message: 'A note cannot link to itself.' })
  return orStorageFull(() => store<AddLinkResult>('POST', '/links', { fromId, toId, reason }))
}

// Removing the link removes the backlink too. A link that is not there is not an error.
export async function removeLink(fromId: string, toId: string): Promise<void> {
  await store('DELETE', `/links${idPath(fromId, toId)}`)
}

// The notes this note links to; a link whose other note is gone is left out.
export function linksFrom(id: string): Promise<Note[]> {
  return store<Note[]>('GET', `/notes${idPath(id)}/links`)
}

// The notes that link to this note.
export function backlinksOf(id: string): Promise<Note[]> {
  return store<Note[]>('GET', `/notes${idPath(id)}/backlinks`)
}
