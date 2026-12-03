import { detectUrls, validateUpload } from '../capture'
import type { Note } from '../notes'

// Turning one file from the folder into a note. Markdown keeps its text; an image becomes a
// screenshot note named after the file. Every note starts unread, which the store also enforces.

const MARKDOWN = /\.(md|markdown)$/i
const IMAGE = /\.(png|jpe?g|webp)$/i

export function isFolderFile(name: string): boolean {
  return MARKDOWN.test(name) || IMAGE.test(name)
}

export type FolderNote =
  | { ok: true; note: Note; image?: { id: string; mime: string; data: Blob } }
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

export async function folderNote(file: File, now: string): Promise<FolderNote> {
  if (IMAGE.test(file.name)) return imageNote(file, now)
  return { ok: true, note: markdownNote(file.name, await file.text(), now) }
}
