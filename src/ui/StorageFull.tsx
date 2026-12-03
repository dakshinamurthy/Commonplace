import { STORAGE_FULL_MESSAGE } from '../notes'

// Shown when the browser had no room for a write (R-005, wireframe 2). What the user typed stays on
// screen; the way out is to delete notes they no longer need (export was removed, 2026-12-03).
export function StorageFull() {
  return (
    <div role="alert">
      <p>{STORAGE_FULL_MESSAGE}</p>
    </div>
  )
}
