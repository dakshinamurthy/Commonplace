import { safeHttpUrl } from './safeUrl'
import type { NoteEdits } from './types'

// Caps from security M-12; the title cap is D-3's "≤200 chars".
const MAX_TITLE = 200
const MAX_TEXT = 100_000
const MAX_TAGS = 20
const MAX_TAG_LENGTH = 50
const MAX_URLS = 100

export type PreparedFields = { ok: true; fields: NoteEdits } | { ok: false; message: string }

// Turns what the reviewer typed into what is stored: trimmed, tags lowercase and unique, URLs checked.
// Anything over a cap is refused with a message instead of being cut short.
export function prepareNoteFields(edits: NoteEdits): PreparedFields {
  const title = edits.title.trim() || 'Untitled'
  const tags = unique(edits.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))
  const urls = edits.urls.map((url) => url.trim()).filter(Boolean)
  const message = firstProblem(title, edits.text, tags, urls)
  if (message) return { ok: false, message }
  const safeUrls = unique(urls.map((url) => safeHttpUrl(url) ?? ''))
  if (safeUrls.includes('')) return { ok: false, message: 'Each URL must start with http:// or https://.' }
  return { ok: true, fields: { title, text: edits.text, tags, urls: safeUrls } }
}

function firstProblem(title: string, text: string, tags: string[], urls: string[]): string | undefined {
  if (title.length > MAX_TITLE) return `Title can be at most ${MAX_TITLE} characters.`
  if (text.length > MAX_TEXT) return `Text can be at most ${MAX_TEXT.toLocaleString('en-US')} characters.`
  if (tags.length > MAX_TAGS) return `A note can have at most ${MAX_TAGS} tags.`
  if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) return `A tag can be at most ${MAX_TAG_LENGTH} characters.`
  if (urls.length > MAX_URLS) return `A note can have at most ${MAX_URLS} URLs.`
  return undefined
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}
