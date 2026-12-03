import { logFailure } from '../capture'
import { addFolderFile, newFolderPaths } from '../notes'
import type { ChosenFolder } from './folderAccess'
import { folderNote, isFolderFile } from './folderNote'

// One Sync (DoD-3): list the folder's images and markdown files, ask the store which it has never
// read, and add a note for each of those. A file already read is never read again (DoD-4); it is
// known by the folder's id and its name, so a renamed file is new and an edited one is not.
// A file that fails is named with why and not recorded, so it is tried again next Sync, and the
// files after it are still read.

export type Skipped = { name: string; reason: string }
export type SyncResult = { folder: string; added: string[]; skipped: Skipped[] }

const COULD_NOT_READ = 'Could not read this file.'

async function filesIn({ folder, id }: ChosenFolder): Promise<Map<string, FileSystemFileHandle>> {
  const files = new Map<string, FileSystemFileHandle>()
  for await (const entry of folder.values()) {
    if (entry.kind === 'file' && isFolderFile(entry.name)) files.set(`${id}/${entry.name}`, entry as FileSystemFileHandle)
  }
  return files
}

// The new note's id, or why the file was not read.
async function readOne(path: string, entry: FileSystemFileHandle, now: string): Promise<string | Skipped | undefined> {
  try {
    const made = await folderNote(await entry.getFile(), now)
    if (!made.ok) return { name: entry.name, reason: made.reason }
    return await addFolderFile(path, made.note, made.image)
  } catch (failure) {
    logFailure('Could not read a folder file.', failure)
    return { name: entry.name, reason: COULD_NOT_READ }
  }
}

export async function syncFolder(chosen: ChosenFolder): Promise<SyncResult> {
  const files = await filesIn(chosen)
  const result: SyncResult = { folder: chosen.folder.name, added: [], skipped: [] }
  const now = new Date().toISOString()
  for (const path of await newFolderPaths([...files.keys()])) {
    const outcome = await readOne(path, files.get(path)!, now)
    if (typeof outcome === 'string') result.added.push(outcome)
    else if (outcome) result.skipped.push(outcome)
  }
  return result
}
