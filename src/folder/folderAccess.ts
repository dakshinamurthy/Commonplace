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

export type FolderAccess =
  | { state: 'unsupported' }
  | { state: 'none' }
  | { state: 'ask'; folder: Folder }
  | { state: 'granted'; folder: Folder }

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
export async function checkAccess(): Promise<FolderAccess> {
  if (!picker()) return { state: 'unsupported' }
  const folder = (await (await handles()).get(HANDLES, KEY)) as Folder | undefined
  if (!folder) return { state: 'none' }
  return (await folder.queryPermission(READ)) === 'granted' ? { state: 'granted', folder } : { state: 'ask', folder }
}

// Asks the user to let the app read the folder again (DoD-2). Needs a click to have just happened.
export async function askAccess(folder: Folder): Promise<boolean> {
  return (await folder.requestPermission(READ)) === 'granted'
}

// The user picks a folder; choosing it grants read access. Undefined when they cancel the picker.
export async function chooseFolder(): Promise<Folder | undefined> {
  const pick = picker()
  if (!pick) return undefined
  try {
    const folder = await pick({ ...READ, id: 'commonplace-folder' })
    await (await handles()).put(HANDLES, folder, KEY)
    return folder
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'AbortError') return undefined
    throw failure
  }
}
