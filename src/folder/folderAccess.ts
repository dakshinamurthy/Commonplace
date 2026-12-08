import { openDB } from 'idb'

// Folder access through the browser's File System Access API (Chromium browsers). The chosen
// folder's handle is kept in IndexedDB, the only place a browser can keep one; it is a pointer to
// the folder, not note data (ADR 0008). Permission is the browser's: it can lapse between visits.

// The parts of the API this module uses; TypeScript's DOM types do not include them yet.
type Permission = 'granted' | 'denied' | 'prompt'
type ReadMode = { mode: 'read' }
export type Folder = FileSystemDirectoryHandle & {
  queryPermission(mode: ReadMode): Promise<Permission>
  requestPermission(mode: ReadMode): Promise<Permission>
  values(): AsyncIterable<FileSystemHandle>
}
type Picker = (options: ReadMode & { id: string }) => Promise<Folder>

// A chosen folder and the id the app gave it. The browser reveals only a folder's name, and two
// folders can share one, so read files are recorded under this id, not the name.
export type ChosenFolder = { folder: Folder; id: string }

export type FolderAccess =
  | { state: 'unsupported' }
  | { state: 'none' }
  | { state: 'ask'; chosen: ChosenFolder }
  | { state: 'granted'; chosen: ChosenFolder }

const DATABASE = 'commonplace-folder'
const HANDLES = 'handles'
const KEY = 'folder'
const READ: ReadMode = { mode: 'read' }

function picker(): Picker | undefined {
  return (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker
}

function handles() {
  return openDB(DATABASE, 1, { upgrade: (db) => db.createObjectStore(HANDLES) })
}

// Whether a folder was chosen, and whether the browser still lets the app read it (DoD-1).
// A folder that was moved or deleted since it was chosen counts as none, so Sync offers the picker.
export async function checkAccess(): Promise<FolderAccess> {
  if (!picker()) return { state: 'unsupported' }
  const chosen = (await (await handles()).get(HANDLES, KEY)) as ChosenFolder | undefined
  if (!chosen?.folder) return { state: 'none' }
  try {
    return (await chosen.folder.queryPermission(READ)) === 'granted' ? { state: 'granted', chosen } : { state: 'ask', chosen }
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'NotFoundError') return { state: 'none' }
    throw failure
  }
}

// Asks the user to let the app read the folder again (DoD-2). Needs a click to have just happened.
export async function askAccess(folder: Folder): Promise<boolean> {
  return (await folder.requestPermission(READ)) === 'granted'
}

// What the user picked: a new folder to watch, or the one already watched (`already`).
export type PickedFolder = ChosenFolder & { already: boolean }

// The user picks a folder; choosing it grants read access. Undefined when they cancel the picker.
// Choosing again replaces the folder; files read from the old one stay recorded under its id.
// Picking the folder already watched keeps its id: a new id would make every file in it look
// unread, so Sync would read them all again (2026-12-07 feedback).
export async function chooseFolder(): Promise<PickedFolder | undefined> {
  const pick = picker()
  if (!pick) return undefined
  let folder: Folder
  try {
    folder = await pick({ ...READ, id: 'commonplace-folder' })
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'AbortError') return undefined
    throw failure
  }
  const db = await handles()
  const watched = (await db.get(HANDLES, KEY)) as ChosenFolder | undefined
  if (watched?.folder && (await isSameFolder(watched.folder, folder))) return { folder, id: watched.id, already: true }
  const chosen = { folder, id: crypto.randomUUID() }
  await db.put(HANDLES, chosen, KEY)
  return { ...chosen, already: false }
}

// A folder moved or deleted since it was watched cannot be compared; it is not the same folder.
async function isSameFolder(watched: Folder, picked: Folder): Promise<boolean> {
  try {
    return await watched.isSameEntry(picked)
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'NotFoundError') return false
    throw failure
  }
}
