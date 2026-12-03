import type { Store } from './database.ts'
import { NOTE_MISSING, type Note, readNote } from './notesStore.ts'

// Saves "from links to" with the reason it was suggested; linking twice keeps one link. Both notes
// are checked in the same transaction, so a deleted note cannot be linked to.
export function addLink(store: Store, fromId: string, toId: string, reason: string) {
  if (fromId === toId) return Promise.resolve({ ok: false as const, reason: 'invalid' as const, message: 'A note cannot link to itself.' })
  return store.transaction(async (tx) => {
    const [from, to] = [await readNote(tx, fromId), await readNote(tx, toId)]
    if (!from || !to) return NOTE_MISSING
    await tx.run('INSERT OR REPLACE INTO note_link VALUES ($1, $2, $3, now())', [fromId, toId, reason])
    return { ok: true as const }
  })
}

// A link that is not there is not an error.
export function removeLink(store: Store, fromId: string, toId: string): Promise<void> {
  return store.transaction((tx) => tx.run('DELETE FROM note_link WHERE from_id = $1 AND to_id = $2', [fromId, toId]))
}

// `direction` picks the far end: the notes this one links to, or the notes linking to it (backlinks).
export function linkedNotes(store: Store, id: string, direction: 'from' | 'to'): Promise<Note[]> {
  const [near, far] = direction === 'from' ? ['from_id', 'to_id'] : ['to_id', 'from_id']
  return store.transaction(async (tx) => {
    const rows = await tx.rows(`SELECT ${far} AS id FROM note_link WHERE ${near} = $1 ORDER BY created_at`, [id])
    const notes = await Promise.all(rows.map((row) => readNote(tx, String(row.id))))
    return notes.filter((note): note is Note => note !== undefined)
  })
}
