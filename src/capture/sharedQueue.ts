import { createOcrWorker } from '../ocr'
import { OcrQueue } from './ocrQueue'

let shared: OcrQueue | undefined

// The one OCR line of this tab, made on first use so the worker is not started until an image arrives.
export function sharedOcrQueue(): OcrQueue {
  shared ??= new OcrQueue({ createWorker: () => createOcrWorker() })
  return shared
}

// Delete all (T-014) calls this: it cancels every OCR job and stops late results being written (M-10).
export function cancelAllOcr(): void {
  shared?.cancelAll()
}
