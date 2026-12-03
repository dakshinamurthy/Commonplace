export type PageMeta = { ok: true; title: string; summary: string } | { ok: false }

const FAILED: PageMeta = { ok: false }

// Asks the app's own `/api/page-meta` (ADR 0007) what a page is called. Any failure, including no
// endpoint at all (a static host, the demo), is `{ ok: false }`, and the draft asks the user to type
// the title (R-005). Only a static message is logged, never the address (M-14).
export async function fetchPageMeta(url: string): Promise<PageMeta> {
  try {
    const response = await fetch(`/api/page-meta?url=${encodeURIComponent(url)}`)
    if (!response.ok) return FAILED // 400, 404 (no endpoint), 502: the user types the title
    const body: unknown = await response.json()
    return isMeta(body) ? { ok: true, title: body.title, summary: body.summary } : failed('Page title answer had the wrong shape.')
  } catch (error: unknown) {
    return failed('Could not ask for the page title.', error)
  }
}

function isMeta(body: unknown): body is { title: string; summary: string } {
  if (typeof body !== 'object' || body === null) return false
  const { title, summary } = body as Record<string, unknown>
  return typeof title === 'string' && typeof summary === 'string'
}

function failed(what: string, error?: unknown): PageMeta {
  console.error(what, error instanceof Error ? error.name : '')
  return FAILED
}
