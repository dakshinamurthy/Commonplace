import { orStorageFull } from './errors'
import { prepareFindings } from './findingsFields'
import { rewriteNote, type UpdateResult } from './notes'
import type { Findings } from './types'

// Saves the reviewer's findings on a note (R-011), replacing any saved before. The shape, the
// enums, `mm:ss` times and the caps are checked first (M-12), and nothing is written when one
// fails. The text of the note is not touched.
export async function saveFindings(id: string, findings: Findings): Promise<UpdateResult> {
  const prepared = prepareFindings(findings)
  if (!prepared.ok) return { ok: false, reason: 'invalid', message: prepared.message }
  return orStorageFull(() => rewriteNote(id, (note) => ({ ...note, findings: prepared.findings })))
}
