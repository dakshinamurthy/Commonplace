import { saveDraft } from '../notes'
import { MAX_UPLOAD_BYTES, NOT_AN_IMAGE_MESSAGE, validateUpload } from './validateUpload'

export type AddImageResult = { ok: true; draftId: string } | { ok: false; message: string }

// Upload: check the file, then store it as a draft with its image (D-18). A refused file leaves
// nothing behind. OCR is added to this path in T-003; until then the draft's text starts empty.
export async function addImage(file: File): Promise<AddImageResult> {
  // Checked before reading, so an oversized file is never loaded into memory.
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: NOT_AN_IMAGE_MESSAGE }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const check = validateUpload(bytes)
  if (!check.ok) return { ok: false, message: check.message }

  const draftId = crypto.randomUUID()
  const attachmentId = crypto.randomUUID()
  // The stored type is the sniffed one; `file.type` is only what the file name suggests.
  const image = { id: attachmentId, data: new Blob([bytes], { type: check.mime }), mime: check.mime }
  const draft = {
    id: draftId,
    attachmentId,
    ocrText: '',
    urls: [],
    ocrStatus: 'done' as const,
    capturedAt: new Date().toISOString(),
  }
  await saveDraft(draft, image)
  return { ok: true, draftId }
}
