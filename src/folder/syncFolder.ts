import { addFolderFile, newFolderPaths } from '../notes'
import type { Folder } from './folderAccess'
import { folderNote, isFolderFile } from './folderNote'

// One Sync (DoD-3): list the folder's images and markdown files, ask the store which it has never
// read, and add a note for each of those. A file already read is never read again (DoD-4). A file
// that cannot become a note is reported, and is not recorded, so a fixed file is read next time.

export type Skipped = { name: string; reason: string }
export type SyncResult = { folder: string; added: string[]; skipped: Skipped[] }

async function filesIn(folder: Folder): Promise<Map<string, File>> {
  const files = new Map<string, File>()
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file' || !isFolderFile(entry.name)) continue
    files.set(`${folder.name}/${entry.name}`, await (entry as FileSystemFileHandle).getFile())
  }
  return files
}

export async function syncFolder(folder: Folder): Promise<SyncResult> {
  const files = await filesIn(folder)
  const result: SyncResult = { folder: folder.name, added: [], skipped: [] }
  const now = new Date().toISOString()
  for (const path of await newFolderPaths([...files.keys()])) {
    const file = files.get(path)!
    const made = await folderNote(file, now)
    if (!made.ok) {
      result.skipped.push({ name: file.name, reason: made.reason })
      continue
    }
    if (await addFolderFile(path, made.note, made.image)) result.added.push(made.note.id)
  }
  return result
}
