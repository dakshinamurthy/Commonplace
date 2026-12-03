import { store } from './api'
import { deleteBrowserData } from './importFromBrowser'

export const CLOSE_OTHER_TABS_MESSAGE = 'Close other Commonplace tabs'

export type DeleteAllResult = { ok: true } | { ok: false; reason: 'blocked'; message: typeof CLOSE_OTHER_TABS_MESSAGE }

// Delete all data (D-24): every draft, note, link and image in the store, and the notes this
// browser kept in IndexedDB before the store. The browser copy goes first: if another tab holds
// it open, nothing is deleted and the user is asked to close that tab.
export async function deleteAllData(): Promise<DeleteAllResult> {
  if (!(await deleteBrowserData())) return { ok: false, reason: 'blocked', message: CLOSE_OTHER_TABS_MESSAGE }
  return store<DeleteAllResult>('POST', '/delete-all')
}
