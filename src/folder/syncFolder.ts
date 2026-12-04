import { BUSY_MESSAGE, canReadScreenshot, logFailure, readScreenshotText, type ScreenshotReading } from '../capture'
import { addFolderFile, newFolderPaths } from '../notes'
import type { ChosenFolder } from './folderAccess'
import { folderNote, isFolderFile } from './folderNote'

// One Sync (DoD-3): list the folder's images and markdown files, ask the store which it has never
// read, and add a note for each of those. A file already read is never read again (DoD-4); it is
// known by the folder's id and its name, so a renamed file is new and an edited one is not.
// A file that fails is named with why and not recorded, so it is tried again next Sync, and the
// files after it are still read.

export type Skipped = { name: string; reason: string }
// `added` are new markdown notes; `drafts` are new screenshots waiting in the inbox for review,
// and each of `readings` settles when a draft's text, then Claude's title and tags, are in
// (as an upload's do; never rejects).
export type SyncResult = { folder: string; added: string[]; drafts: string[]; skipped: Skipped[]; readings: Promise<void>[] }
type Read = { noteId?: string; draftId?: string; reading?: ScreenshotReading }

const COULD_NOT_READ = 'Could not read this file.'

async function filesIn({ folder, id }: ChosenFolder): Promise<Map<string, FileSystemFileHandle>> {
  const files = new Map<string, FileSystemFileHandle>()
  for await (const entry of folder.values()) {
    if (entry.kind === 'file' && isFolderFile(entry.name)) files.set(`${id}/${entry.name}`, entry as FileSystemFileHandle)
  }
  return files
}

// The new note's or draft's id, or why the file was not read. An image takes the upload's path
// from here: a pending screenshot draft, then OCR fills in its text (readScreenshotText).
async function readOne(path: string, entry: FileSystemFileHandle, now: string): Promise<Read | Skipped> {
  try {
    const made = await folderNote(await entry.getFile(), now)
    if (!made.ok) return { name: entry.name, reason: made.reason }
    if (made.image && !canReadScreenshot()) return { name: entry.name, reason: BUSY_MESSAGE }
    const added = await addFolderFile(path, made.note, made.image)
    if (!added.draftId || !made.image) return added
    return { ...added, reading: readScreenshotText(added.draftId, made.image.data) }
  } catch (failure) {
    logFailure('Could not read a folder file.', failure)
    return { name: entry.name, reason: COULD_NOT_READ }
  }
}

export async function syncFolder(chosen: ChosenFolder): Promise<SyncResult> {
  const files = await filesIn(chosen)
  const result: SyncResult = { folder: chosen.folder.name, added: [], drafts: [], skipped: [], readings: [] }
  const now = new Date().toISOString()
  for (const path of await newFolderPaths([...files.keys()])) {
    const outcome = await readOne(path, files.get(path)!, now)
    if ('reason' in outcome) result.skipped.push(outcome)
    if ('noteId' in outcome && outcome.noteId) result.added.push(outcome.noteId)
    if ('draftId' in outcome && outcome.draftId) result.drafts.push(outcome.draftId)
    if ('reading' in outcome && outcome.reading) result.readings.push(outcome.reading.ocrDone, outcome.reading.suggestDone)
  }
  return result
}
