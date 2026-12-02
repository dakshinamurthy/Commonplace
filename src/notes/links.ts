import { getDb } from './db'
import { orStorageFull, type StorageFull } from './errors'
import type { Note } from './types'

export type AddLinkResult = { ok: true } | { ok: false; reason: 'missing' | 'invalid'; message: string } | StorageFull

// Saves "from links to" with the reason it was suggested. The record is the only copy of the link:
// the target's backlink is read back from it, never written to a note (D-10). Both notes are checked
// in the same transaction, so a note deleted in another tab cannot be linked to. Linking twice
// keeps one link.
export async function addLink(fromId: string, toId: string, reason: string): Promise<AddLinkResult> {
  if (fromId === toId) return { ok: false, reason: 'invalid', message: 'A note cannot link to itself.' }
  return orStorageFull(async () => {
    const tx = (await getDb()).transaction(['notes', 'links'], 'readwrite')
    const [from, to] = await Promise.all([tx.objectStore('notes').get(fromId), tx.objectStore('notes').get(toId)])
    if (!from || !to) {
      await tx.done
      return { ok: false as const, reason: 'missing' as const, message: 'This note no longer exists.' }
    }
    const link = { fromId, toId, reason, createdAt: new Date().toISOString() }
    await Promise.all([tx.objectStore('links').put(link), tx.done])
    return { ok: true as const }
  })
}

// Removing the link removes the backlink too, because there is only one record. A link that is not
// there is not an error.
export async function removeLink(fromId: string, toId: string): Promise<void> {
  await (await getDb()).delete('links', [fromId, toId])
}

// The notes this note links to.
export async function linksFrom(id: string): Promise<Note[]> {
  const db = await getDb()
  const links = (await db.getAll('links')).filter((link) => link.fromId === id)
  return notesFor(links.map((link) => link.toId))
}

// The notes that link to this note, found through the `toId` index.
export async function backlinksOf(id: string): Promise<Note[]> {
  const db = await getDb()
  const links = await db.getAllFromIndex('links', 'toId', id)
  return notesFor(links.map((link) => link.fromId))
}

// A link whose other note is gone is left out rather than shown broken.
async function notesFor(ids: string[]): Promise<Note[]> {
  const db = await getDb()
  const notes = await Promise.all(ids.map((id) => db.get('notes', id)))
  return notes.filter((note): note is Note => note !== undefined)
}
