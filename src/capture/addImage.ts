import { type DraftOcrFields, saveDraft, type StorageFull, updateDraftIfExists } from '../notes'
import { classifyAndWait, POLL_MS, type ReadingOutcome } from './classifyScreenshot'
import { discardDraft } from './discardDraft'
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
  | ({ ok: true; draftId: string } & ScreenshotReading)
  | { ok: false; message: string }
  | StorageFull

// Upload: check the file, store it as a pending draft with its image, and queue it for OCR (D-18,
// M-5). A refused file leaves nothing behind.
export async function addImage(file: File, queue: OcrQueue = sharedOcrQueue(), everyMs = POLL_MS): Promise<AddImageResult> {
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

  return { ok: true, draftId, ...readScreenshotText(draftId, image.data, queue, everyMs) }
}

// Whether another screenshot can be read now; when not, Sync leaves the image for the next Sync.
export function canReadScreenshot(queue: OcrQueue = sharedOcrQueue()): boolean {
  return queue.hasRoom()
}

// `ocrDone` settles once the text is in the draft; `queued` once the store's classify queue has it
// (or it will not be classified); `outcome` once the screenshot has ended as a draft, been ignored,
// or gone (Discard, Delete all). None rejects.
export type ScreenshotReading = { ocrDone: Promise<void>; queued: Promise<void>; outcome: Promise<ReadingOutcome> }

// Reads a saved screenshot draft's text into it, then has Claude classify it and waits for the
// answer (D-1, D-4). A screenshot with no text is discarded without asking Claude (D-17). Upload and
// folder Sync both end here, so a screenshot from either lands in the inbox the same way.
export function readScreenshotText(draftId: string, image: Blob, queue: OcrQueue = sharedOcrQueue(), everyMs = POLL_MS): ScreenshotReading {
  const read = finishOcr(draftId, queue.enqueue(draftId, image))
  let onQueued: () => void = () => undefined
  const queued = new Promise<void>((resolve) => (onQueued = resolve))
  const outcome = read.then((found) => afterOcr(draftId, found, everyMs, onQueued)).finally(onQueued)
  return { ocrDone: read.then(() => undefined), queued, outcome }
}

async function afterOcr(draftId: string, found: Found, everyMs: number, onQueued: () => void): Promise<ReadingOutcome> {
  if (found === 'gone') return { status: 'gone' }
  if (found === 'no-text') return discardWithoutText(draftId)
  return classifyAndWait(draftId, everyMs, onQueued)
}

async function discardWithoutText(draftId: string): Promise<ReadingOutcome> {
  try {
    await discardDraft(draftId)
    return { status: 'ignored', reason: 'no-text' }
  } catch (failure) {
    logFailure('Could not discard a screenshot with no text.', failure)
    return { status: 'draft' }
  }
}

// What OCR left: no draft to go on with, a draft with no text, or one to classify. A failed reading
// is classified too: the store settles it as Not classified, so the draft offers Retry (R-006).
type Found = 'gone' | 'no-text' | 'classify'

// Writes the outcome into the draft, and says what it found. Nothing is written for a job that was
// cancelled or is stale (Discard, Delete all): the generation check is the second guard after
// `updateDraftIfExists` (M-10).
async function finishOcr(draftId: string, job: OcrJob | undefined): Promise<Found> {
  try {
    const outcome: OcrOutcome = job ? await job.result : { status: 'failed' }
    if (outcome.status === 'cancelled' || job?.isStale()) return 'gone'
    if (!(await updateDraftIfExists(draftId, fieldsFor(outcome)))) return 'gone'
    return outcome.status === 'done' && outcome.text.trim() === '' ? 'no-text' : 'classify'
  } catch (failure) {
    logFailure('Could not save the OCR result.', failure)
    return 'gone'
  }
}

function fieldsFor(outcome: OcrOutcome): Partial<DraftOcrFields> {
  if (outcome.status !== 'done') return { ocrStatus: 'failed' }
  return { ocrText: outcome.text, urls: detectUrls(outcome.text), ocrStatus: 'done' as const }
}
