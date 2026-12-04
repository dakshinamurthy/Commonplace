import { listDrafts, updateDraftIfExists } from '../notes'
import { suggest } from './addImage'
import type { OcrQueue } from './ocrQueue'
import { sharedOcrQueue } from './sharedQueue'

// A draft is `pending` only while this tab is reading it. After a reload the job is gone, so a
// pending draft with no job is marked `failed`; its image is kept and the reviewer can type the text.
//
// A draft whose suggestion was still `pending` is asked for again: the store runs it once, or says
// it is already running, so a reload never leaves "Claude is suggesting…" on screen for good
// (review F1).
export async function failInterruptedOcr(queue: OcrQueue = sharedOcrQueue()): Promise<number> {
  const drafts = await listDrafts()
  drafts.filter((draft) => draft.ocrStatus === 'done' && draft.suggestStatus === 'pending').forEach((draft) => void suggest(draft.id))
  const orphans = drafts.filter((draft) => draft.ocrStatus === 'pending' && !queue.has(draft.id))
  const results = await Promise.all(orphans.map((draft) => updateDraftIfExists(draft.id, { ocrStatus: 'failed' })))
  return results.filter(Boolean).length
}
