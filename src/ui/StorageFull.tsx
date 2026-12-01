import { STORAGE_FULL_MESSAGE } from '../notes'

// Shown when the browser had no room for a write (R-005, wireframe 2). What the user typed stays on
// screen; the way out is to export and remove notes.
export function StorageFull() {
  return (
    <div role="alert">
      <p>{STORAGE_FULL_MESSAGE}</p>
      {/* T-010 adds the Export button here (user, 2026-12-01: build it after T-010). */}
    </div>
  )
}
