import type { Draft } from '../../notes'

// One saved reel or post, as read from Instagram's export (instagram-import, ADR 0009).
export type SavedItem = { url: string; kind: 'reel' | 'post'; author: string; savedAt?: number; collection?: string }
export type ParsedSaved = { ok: true; items: SavedItem[]; unreadable: number } | { ok: false }

// Every string from the file is untrusted (SC-002): trimmed and capped before it is stored. Both
// become tags, which notes caps at 50 characters; a collection also becomes `category:<name>`.
const MAX_AUTHOR = 50
const MAX_COLLECTION = 50 - 'category:'.length
const HOSTS = new Set(['www.instagram.com', 'instagram.com'])
// Instagram's shortcodes are letters, digits, - and _.
const SHORTCODE = /^[A-Za-z0-9_-]{1,64}$/
const KINDS: Record<string, SavedItem['kind']> = { reel: 'reel', p: 'post', tv: 'post' }

type Entry = { title?: unknown; string_map_data?: Record<string, { href?: unknown; value?: unknown; timestamp?: unknown }> }

// Only https links to a post, reel or video on instagram.com, normalised so a re-import of the
// same item matches exactly (D-11).
export function instagramUrl(raw: string): { url: string; kind: SavedItem['kind'] } | undefined {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return undefined
  }
  const [segment, code] = parsed.pathname.split('/').filter(Boolean)
  const kind = segment !== undefined && Object.hasOwn(KINDS, segment) ? KINDS[segment] : undefined
  if (parsed.protocol !== 'https:' || !HOSTS.has(parsed.hostname) || !kind || !code || !SHORTCODE.test(code)) return undefined
  return { url: `https://www.instagram.com/${segment}/${code}/`, kind }
}

// Instagram usernames are letters, digits, . and _. Anything else in the file's author is dropped,
// so it can't split into extra tags at a comma or reverse a title's text (security F-2, CWE-116).
function authorOf(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[^A-Za-z0-9._]/g, '').slice(0, MAX_AUTHOR) : ''
}

// A collection name keeps its words but loses commas (the tag separator), colons (so it can't
// make a second `category:` tag, code review #2) and every control or format character,
// direction overrides included (security F-2).
function collectionOf(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\p{C},:]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_COLLECTION)
}

// Seconds since 1970, from 2010 (before Instagram) to 2100; anything else is no date (security F-3).
function savedAtOf(value: unknown): number | undefined {
  return typeof value === 'number' && value >= 1262304000 && value < 4102444800 ? value : undefined
}

function entriesOf(json: unknown, key: string): Entry[] | undefined {
  const list = (json as Record<string, unknown> | null)?.[key]
  return Array.isArray(list) ? (list as Entry[]) : undefined
}

// `saved_posts.json`. A file without `saved_saved_media` is not a saved-posts export; an entry
// whose link isn't an Instagram post or reel is counted, not imported (D-12).
export function parseSaved(json: unknown): ParsedSaved {
  const entries = entriesOf(json, 'saved_saved_media')
  if (!entries) return { ok: false }
  const items = entries.map(savedItemOf).filter((item) => item !== undefined)
  return { ok: true, items, unreadable: entries.length - items.length }
}

function savedItemOf(entry: Entry | null): SavedItem | undefined {
  const saved = entry?.string_map_data?.['Saved on']
  const link = linkOf(saved?.href)
  const author = authorOf(entry?.title)
  if (!link || !author) return undefined
  const savedAt = savedAtOf(saved?.timestamp)
  return { ...link, author, ...(savedAt !== undefined && { savedAt }) }
}

function linkOf(href: unknown) {
  return typeof href === 'string' ? instagramUrl(href) : undefined
}

// `saved_collections.json`: a header entry names a collection, and the entries after it are its
// items. Returns each item's normalised link → collection name.
export function parseCollections(json: unknown): Map<string, string> {
  const byUrl = new Map<string, string>()
  let current = ''
  for (const entry of entriesOf(json, 'saved_saved_collections') ?? []) {
    const name = entry?.string_map_data?.Name
    const link = linkOf(name?.href)
    if (!link) current = collectionOf(name?.value)
    else if (current) byUrl.set(link.url, current)
  }
  return byUrl
}

function savedDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

// The draft an item becomes (R-003–R-006, D-9): a link draft with its title already set, so the
// page is never fetched, and exactly one category tag.
export function toDraft(item: SavedItem, capturedAt: string): Draft {
  // Lowercase, as notes stores every tag (noteFields), so Keep doesn't change them.
  const collection = item.collection?.toLowerCase()
  const author = item.author.toLowerCase()
  return {
    id: crypto.randomUUID(),
    source: 'link',
    title: `＠${item.author} · ${item.kind}${item.savedAt === undefined ? '' : ` · saved ${savedDate(item.savedAt)}`}`,
    fetchStatus: 'done',
    ocrText: '',
    urls: [item.url],
    ocrStatus: 'done',
    capturedAt,
    tags: [author, ...(collection ? [collection] : []), `category:${collection || 'uncategorised'}`],
  }
}
