import { detectUrls, validateUpload } from '../capture'
import type { Note } from '../notes'
import { type DigestLink, digestLinks, isDigest } from './digest'

// Turning one file from the folder into a note. Markdown keeps its text; an image becomes a
// screenshot note named after the file. Every note starts unread, which the store also enforces.

const MARKDOWN = /\.(md|markdown)$/i
const IMAGE = /\.(png|jpe?g|webp)$/i
const PDF = /\.pdf$/i

// A PDF is not made into a note here: its bytes go to the store, which converts it (src/pdf).
export function isPdfFile(name: string): boolean {
  return PDF.test(name)
}

export function isFolderFile(name: string): boolean {
  return MARKDOWN.test(name) || IMAGE.test(name) || PDF.test(name)
}

export type FolderNote =
  | { ok: true; note: Note; image?: { id: string; mime: string; data: Blob }; links?: DigestLink[] }
  | { ok: false; reason: string }

function baseNote(name: string, now: string): Note {
  return { id: crypto.randomUUID(), title: name, text: '', tags: [], urls: [], source: 'markdown', capturedAt: now, updatedAt: now, read: false }
}

// The title is the first `# ` heading, else the file name without its extension.
export function markdownNote(name: string, text: string, now: string): Note {
  const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim()
  const title = (heading || name.replace(MARKDOWN, '')).slice(0, 200)
  return { ...baseNote(name, now), title, text, urls: detectUrls(text) }
}

// An image goes through the same checks as an upload (its own bytes, size and pixel count).
export async function imageNote(file: File, now: string): Promise<FolderNote> {
  const data = new Uint8Array(await file.arrayBuffer())
  const check = validateUpload(data)
  if (!check.ok) return { ok: false, reason: check.message }
  const image = { id: crypto.randomUUID(), mime: check.mime, data: new Blob([data], { type: check.mime }) }
  return { ok: true, note: { ...baseNote(file.name, now), source: 'screenshot', attachmentId: image.id }, image }
}

// A note's text is for reading, not for whole books: larger markdown files are named and skipped.
export const MAX_MARKDOWN_BYTES = 1024 * 1024
export const MARKDOWN_TOO_LARGE = 'Markdown files over 1 MB are not read.'
export const NO_ARTICLES = 'This digest lists no articles.'

export async function folderNote(file: File, now: string): Promise<FolderNote> {
  if (IMAGE.test(file.name)) return imageNote(file, now)
  if (file.size > MAX_MARKDOWN_BYTES) return { ok: false, reason: MARKDOWN_TOO_LARGE }
  const text = await file.text()
  if (!isDigest(text)) return { ok: true, note: markdownNote(file.name, text, now) }
  // A digest's articles each become a link draft; its own note is never made.
  const links = digestLinks(text)
  return links.length > 0 ? { ok: true, note: markdownNote(file.name, '', now), links } : { ok: false, reason: NO_ARTICLES }
}
