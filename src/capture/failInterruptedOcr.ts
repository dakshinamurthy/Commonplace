import { listDrafts, updateDraftIfExists } from '../notes'
import type { OcrQueue } from './ocrQueue'
import { sharedOcrQueue } from './sharedQueue'

// A draft is `pending` only while this tab is reading it. After a reload the job is gone, so a
// pending draft with no job is marked `failed`; its image is kept and the reviewer can type the text.
// Classification runs in the store, so a reload interrupts nothing there (D-10).
export async function failInterruptedOcr(queue: OcrQueue = sharedOcrQueue()): Promise<number> {
  const drafts = await listDrafts()
  const orphans = drafts.filter((draft) => draft.ocrStatus === 'pending' && !queue.has(draft.id))
  const results = await Promise.all(orphans.map((draft) => updateDraftIfExists(draft.id, { ocrStatus: 'failed' })))
  return results.filter(Boolean).length
}
