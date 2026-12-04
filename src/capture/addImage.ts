import { saveDraft, type StorageFull, updateDraftIfExists } from '../notes'
import { detectUrls } from './detectUrls'
import { logFailure } from './logFailure'
import type { OcrJob, OcrOutcome, OcrQueue } from './ocrQueue'
import { sharedOcrQueue } from './sharedQueue'
import { MAX_UPLOAD_BYTES, NOT_AN_IMAGE_MESSAGE, validateUpload } from './validateUpload'

export const BUSY_MESSAGE = 'Too many screenshots are waiting to be read. Try again in a moment.'

// `ocrDone` settles once the text has been read and written to the draft (or reading failed or was
// cancelled); it never rejects. The draft itself is usable straight away, as `pending`. When the
// browser is full the image is not stored and no OCR runs (R-005).
export type AddImageResult =
  | { ok: true; draftId: string; ocrDone: Promise<void> }
  | { ok: false; message: string }
  | StorageFull

// Upload: check the file, store it as a pending draft with its image, and queue it for OCR (D-18,
// M-5). A refused file leaves nothing behind.
export async function addImage(file: File, queue: OcrQueue = sharedOcrQueue()): Promise<AddImageResult> {
  // Checked before reading, so an oversized file is never loaded into memory.
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: NOT_AN_IMAGE_MESSAGE }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const check = validateUpload(bytes)
  if (!check.ok) return { ok: false, message: check.message }
  if (!queue.hasRoom()) return { ok: false, message: BUSY_MESSAGE }

  const draftId = crypto.randomUUID()
  const attachmentId = crypto.randomUUID()
  // The stored type is the sniffed one; `file.type` is only what the file name suggests.
  const image = { id: attachmentId, data: new Blob([bytes], { type: check.mime }), mime: check.mime }
  const capturedAt = new Date().toISOString()
  const saved = await saveDraft({ id: draftId, source: 'screenshot', attachmentId, ocrText: '', urls: [], ocrStatus: 'pending', capturedAt }, image)
  if (!saved.ok) return saved

  return { ok: true, draftId, ocrDone: readScreenshotText(draftId, image.data, queue) }
}

// Whether another screenshot can be read now; when not, Sync leaves the image for the next Sync.
export function canReadScreenshot(queue: OcrQueue = sharedOcrQueue()): boolean {
  return queue.hasRoom()
}

// Reads a saved screenshot draft's text into it. Upload and folder Sync both end here, so a
// screenshot from either lands in the inbox the same way. Never rejects.
export function readScreenshotText(draftId: string, image: Blob, queue: OcrQueue = sharedOcrQueue()): Promise<void> {
  return finishOcr(draftId, queue.enqueue(draftId, image))
}

// Writes the outcome into the draft. Nothing is written for a job that was cancelled or is stale
// (Discard, Delete all): the generation check is the second guard after `updateDraftIfExists` (M-10).
async function finishOcr(draftId: string, job: OcrJob | undefined): Promise<void> {
  try {
    const outcome: OcrOutcome = job ? await job.result : { status: 'failed' }
    if (outcome.status === 'cancelled' || job?.isStale()) return
    await updateDraftIfExists(draftId, fieldsFor(outcome))
  } catch (failure) {
    logFailure('Could not save the OCR result.', failure)
  }
}

function fieldsFor(outcome: OcrOutcome) {
  if (outcome.status !== 'done') return { ocrStatus: 'failed' as const }
  return { ocrText: outcome.text, urls: detectUrls(outcome.text), ocrStatus: 'done' as const }
}
