import type { Store } from './database.ts'
import { type Attachment, writeAttachment } from './draftsStore.ts'
import { type Note, writeNote } from './notesStore.ts'

// A file read from the user's folder: where it was, the note made from it, and its image if any.
// `path` is the folder's name and the file's path inside it; the browser does not reveal more.
export type FolderFile = { path: string; note: Note; attachment?: Attachment }

// Of the files in the folder now, the ones never read before (DoD-4).
export function newPaths(store: Store, paths: string[]): Promise<string[]> {
  return store.transaction(async (tx) => {
    const read = await tx.rows("SELECT path FROM folder_file WHERE path IN (SELECT unnest(from_json($1, '[\"VARCHAR\"]')))", [JSON.stringify(paths)])
    const seen = new Set(read.map((row) => String(row.path)))
    return paths.filter((path) => !seen.has(path))
  })
}

// The note, its image and the record that the file was read go in one transaction: a file is
// either read once with its note, or not at all. A path already read changes nothing (DoD-4).
// Like any new item, the note starts unread.
export function addFolderFile(store: Store, file: FolderFile): Promise<{ added: boolean }> {
  return store.transaction(async (tx) => {
    if (await tx.first('SELECT 1 FROM folder_file WHERE path = $1', [file.path])) return { added: false }
    if (file.attachment) await writeAttachment(tx, file.attachment)
    await writeNote(tx, { ...file.note, read: false })
    await tx.run('INSERT INTO folder_file VALUES ($1, $2, $3::TIMESTAMPTZ)', [file.path, file.note.id, new Date().toISOString()])
    return { added: true }
  })
}
