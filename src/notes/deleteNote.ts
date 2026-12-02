import { getDb } from './db'

export type DeleteNoteResult = { ok: true } | { ok: false; reason: 'missing'; message: string }

// Deletes one note with its screenshot and every link to or from it, in one transaction, so no
// backlink is left pointing at a note that is gone and no image is left without its note.
export async function deleteNote(id: string): Promise<DeleteNoteResult> {
  const tx = (await getDb()).transaction(['notes', 'attachments', 'links'], 'readwrite')
  const note = await tx.objectStore('notes').get(id)
  if (!note) {
    await tx.done
    return { ok: false, reason: 'missing', message: 'This note no longer exists.' }
  }
  const links = tx.objectStore('links')
  const outgoing = (await links.getAll()).filter((link) => link.fromId === id)
  const incoming = await links.index('toId').getAll(id)
  await Promise.all([
    tx.objectStore('notes').delete(id),
    ...(note.attachmentId === undefined ? [] : [tx.objectStore('attachments').delete(note.attachmentId)]),
    ...[...outgoing, ...incoming].map((link) => links.delete([link.fromId, link.toId])),
    tx.done,
  ])
  return { ok: true }
}
