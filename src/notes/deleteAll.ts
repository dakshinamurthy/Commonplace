import { closeDb, databaseName } from './db'

export const CLOSE_OTHER_TABS_MESSAGE = 'Close other Commonplace tabs'

export type DeleteAllResult = { ok: true } | { ok: false; reason: 'blocked'; message: typeof CLOSE_OTHER_TABS_MESSAGE }

// Delete all data (D-24, M-11): deletes the whole database, so every draft, note, link and image
// goes together and nothing is left to read. This tab's own connection is closed first so it does
// not block itself; other tabs of the app close theirs when they hear the delete (`getDb`). A tab
// that keeps its connection blocks the delete: the data stays, and the caller says to close it.
// The browser still finishes a blocked delete once that tab closes, which is what the user asked for.
export async function deleteAllData(): Promise<DeleteAllResult> {
  await closeDb()
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName())
    request.onsuccess = () => resolve({ ok: true })
    request.onblocked = () => resolve({ ok: false, reason: 'blocked', message: CLOSE_OTHER_TABS_MESSAGE })
    request.onerror = () => reject(request.error ?? new Error('Could not delete the database.'))
  })
}
