// GET /api/page-meta?url= (URL notes D-1, ADR 0007): asks an https page what it is called and what
// it is about, so a link added as a note arrives with a title. Runs in the Vite dev and preview
// servers only; a static host has no endpoint and the app falls back to typing (R-005).

export type PageMetaAnswer =
  | { status: 200; body: { title: string; summary: string } }
  | { status: 400; body: { error: 'https-only' } }
  | { status: 502; body: { error: 'unreadable' } }

export type FetchPage = (url: string) => Promise<Response>

const HTTPS_ONLY = { status: 400, body: { error: 'https-only' } } as const
const UNREADABLE = { status: 502, body: { error: 'unreadable' } } as const

export async function pageMeta(url: string, fetchPage: FetchPage): Promise<PageMetaAnswer> {
  if (!isHttps(url)) return HTTPS_ONLY // D-9: anything else is never fetched
  if (isYouTubeVideo(url)) return youTubeMeta(url, fetchPage)
  let html: string
  try {
    const response = await fetchPage(url)
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('text/html')) return UNREADABLE
    html = await response.text()
  } catch {
    // A network failure is the page being unreadable, which is a normal answer here, not an error.
    return UNREADABLE
  }
  const head = readHead(html)
  return head.title ? { status: 200, body: head } : UNREADABLE
}

// R-012: a video page's own head is a heavy script-built page, so YouTube's public oEmbed answers
// instead: the video's title, and its channel as the summary.
const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be'])

function isYouTubeVideo(url: string): boolean {
  const { host, pathname } = new URL(url)
  return YOUTUBE_HOSTS.has(host) && (host === 'youtu.be' || pathname === '/watch')
}

async function youTubeMeta(url: string, fetchPage: FetchPage): Promise<PageMetaAnswer> {
  try {
    const response = await fetchPage(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`)
    if (!response.ok) return UNREADABLE // a private or removed video
    const body: unknown = await response.json()
    const { title, author_name: author } = (body ?? {}) as Record<string, unknown>
    if (typeof title !== 'string' || !title.trim()) return UNREADABLE
    return { status: 200, body: { title: asText(title), summary: typeof author === 'string' ? `by ${asText(author)}` : '' } }
  } catch {
    return UNREADABLE // a network failure is an unreadable page here, as for any page
  }
}

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}

// D-4: og:title, then <title>; og:description, then the description meta. Only the head is read.
// Each pattern is one character class bounded by a delimiter, so none can backtrack on hostile pages.
export function readHead(html: string): { title: string; summary: string } {
  const end = html.toLowerCase().indexOf('</head>')
  const head = end === -1 ? '' : html.slice(0, end)
  const meta = metaContents(head)
  const title = meta.get('og:title') ?? /<title[^>]*>([^<]*)<\/title>/i.exec(head)?.[1] ?? ''
  const summary = meta.get('og:description') ?? meta.get('description') ?? ''
  return { title: asText(title), summary: asText(summary) }
}

// Every <meta> keyed by its `property` or `name`, lowercased; the first of each wins.
function metaContents(head: string): Map<string, string> {
  const found = new Map<string, string>()
  // Quoted values may hold `>`; the three branches start with different characters, so no backtracking.
  for (const [tag] of head.matchAll(/<meta\s(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = attributes(tag)
    const key = (attrs.get('property') ?? attrs.get('name'))?.toLowerCase()
    const content = attrs.get('content')
    if (key && content !== undefined && !found.has(key)) found.set(key, content)
  }
  return found
}

function attributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>()
  for (const match of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs.set((match[1] ?? '').toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '')
  }
  return attrs
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

// Markup first, then entities, so `&lt;b&gt;` becomes the text "<b>" rather than a removed tag.
function asText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => decodeEntity(entity, code))
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeEntity(entity: string, code: string): string {
  if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? entity
  const point = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity
}
