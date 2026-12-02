import { discardDraft as removeDraft } from '../notes'
import type { OcrQueue } from './ocrQueue'
import { sharedOcrQueue } from './sharedQueue'

// Discard: stops the draft's OCR job first, then removes the draft and its image (M-10). A result
// that still arrives is not written, and `updateDraftIfExists` would refuse it anyway.
export async function discardDraft(id: string, queue: OcrQueue = sharedOcrQueue()): Promise<void> {
  queue.cancel(id)
  await removeDraft(id)
}
