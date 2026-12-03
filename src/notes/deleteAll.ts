import { store } from './api'

export const CLOSE_OTHER_TABS_MESSAGE = 'Close other Commonplace tabs'

// `blocked` came from IndexedDB, where another tab could hold the database open. The store has no
// such case; the type stays until the Settings screen drops that branch.
export type DeleteAllResult = { ok: true } | { ok: false; reason: 'blocked'; message: typeof CLOSE_OTHER_TABS_MESSAGE }

// Delete all data (D-24): every draft, note, link and image, in one store transaction.
export function deleteAllData(): Promise<DeleteAllResult> {
  return store<DeleteAllResult>('POST', '/delete-all')
}
