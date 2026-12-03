export const STORAGE_FULL_MESSAGE = 'Browser storage is full — delete notes you no longer need'

// What a write returns when the browser has no space left (R-005, D-23). Nothing was written: the
// transaction is abandoned whole, so a draft stays a draft.
export type StorageFull = { ok: false; reason: 'storage-full'; message: typeof STORAGE_FULL_MESSAGE }

const STORAGE_FULL: StorageFull = { ok: false, reason: 'storage-full', message: STORAGE_FULL_MESSAGE }

function isQuotaExceeded(error: unknown): boolean {
  // Checked by name: the error is a DOMException, which can come from another realm.
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'QuotaExceededError'
}

// Runs a storage write. A full browser becomes a typed result the caller can show; any other
// failure is rethrown, so it is never mistaken for a full browser.
export async function orStorageFull<T>(write: () => Promise<T>): Promise<T | StorageFull> {
  try {
    return await write()
  } catch (failure) {
    if (isQuotaExceeded(failure)) return STORAGE_FULL
    throw failure
  }
}
