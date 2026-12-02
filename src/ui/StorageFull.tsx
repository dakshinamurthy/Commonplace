import { STORAGE_FULL_MESSAGE } from '../notes'
import { ExportButton } from './ExportButton'

// Shown when the browser had no room for a write (R-005, wireframe 2). What the user typed stays on
// screen; the way out is to export and remove notes, so the export is offered right here (D-23).
export function StorageFull() {
  return (
    <div role="alert">
      <p>{STORAGE_FULL_MESSAGE}</p>
      <ExportButton label="Export" />
    </div>
  )
}
