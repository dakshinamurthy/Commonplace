import { type ImageMime, readImageHeader } from './imageHeader'

// The exact wording of R-001 and D-18.
export const NOT_AN_IMAGE_MESSAGE = 'File must be a PNG, JPEG or WebP under 10 MB'
export const TOO_LARGE_MESSAGE = 'Image is too large: max 25 megapixels'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const MAX_PIXELS = 25_000_000

export type UploadCheck =
  | { ok: true; mime: ImageMime; width: number; height: number }
  | { ok: false; message: string }

// Decides from the file's own bytes whether it may be stored (D-18). The browser's `type` field and
// the file name are only the extension, so they are never consulted. The size comes from the header,
// so a small file that declares a huge image is refused before anything decodes it (M-5).
export function validateUpload(bytes: Uint8Array): UploadCheck {
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, message: NOT_AN_IMAGE_MESSAGE }
  const header = readImageHeader(bytes)
  if (!header || header.width === 0 || header.height === 0) return { ok: false, message: NOT_AN_IMAGE_MESSAGE }
  if (header.width * header.height > MAX_PIXELS) return { ok: false, message: TOO_LARGE_MESSAGE }
  return { ok: true, ...header }
}
