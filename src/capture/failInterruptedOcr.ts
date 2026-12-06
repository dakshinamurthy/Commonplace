import { listDrafts, updateDraftIfExists } from '../notes'
import { classifyScreenshot } from './classifyScreenshot'
import type { OcrQueue } from './ocrQueue'
import { sharedOcrQueue } from './sharedQueue'

// A draft is `pending` only while this tab is reading it. After a reload the job is gone, so a
// pending draft with no job is marked `failed`; its image is kept and the reviewer can type the text.
// Classification runs in the store, so a reload interrupts nothing there (D-10). Each orphan is then
// classified like any failed reading, so it ends Not classified with Retry (R-006, TC-016).
export async function failInterruptedOcr(queue: OcrQueue = sharedOcrQueue()): Promise<number> {
  const drafts = await listDrafts()
  const orphans = drafts.filter((draft) => draft.ocrStatus === 'pending' && !queue.has(draft.id))
  const results = await Promise.all(orphans.map((draft) => failAndClassify(draft.id)))
  return results.filter(Boolean).length
}

async function failAndClassify(draftId: string): Promise<boolean> {
  if (!(await updateDraftIfExists(draftId, { ocrStatus: 'failed' }))) return false
  await classifyScreenshot(draftId)
  return true
}
