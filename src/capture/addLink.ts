import { listDrafts, saveDraft, safeHttpUrl, updateDraftIfExists } from '../notes'
import { fetchPageMeta, type PageMeta } from '../pagemeta'
import { isHomePage } from './detectUrls'

export type AddLinkResult = { ok: true; draftId: string; fetchDone: Promise<void> } | { ok: false; message: string }

const NOT_A_LINK = 'Paste a full address that starts with http:// or https://.'

// + New › URL (R-003): checks the address, saves a link draft at once, then fills its title and
// text from the page (R-004). An http link is saved but never fetched (D-9), so it opens ready to
// type (R-005). `fetchDone` settles when the draft has its answer; the UI follows the draft.
export async function addLink(raw: string, fetchMeta: (url: string) => Promise<PageMeta> = fetchPageMeta): Promise<AddLinkResult> {
  const href = safeHttpUrl(raw.trim())
  if (!href) return { ok: false, message: NOT_A_LINK }
  if (isHomePage(href)) return { ok: false, message: `${new URL(href).host} is a home page. Paste the address of the page itself.` }

  const https = new URL(href).protocol === 'https:'
  const draftId = crypto.randomUUID()
  const capturedAt = new Date().toISOString()
  const saved = await saveDraft({ id: draftId, source: 'link', ocrText: '', urls: [href], ocrStatus: 'done', fetchStatus: https ? 'pending' : 'failed', capturedAt })
  if (!saved.ok) return saved
  return { ok: true, draftId, fetchDone: https ? fill(draftId, href, fetchMeta) : Promise.resolve() }
}

// The link drafts whose title is being fetched in this tab. A reload loses the fetch, so the draft
// would wait forever; `failInterruptedFetch` lets the user type the title instead (R-005).
const inFlight = new Set<string>()

// Writes only into a draft that still exists, so an answer after Discard changes nothing (M-10).
// The draft stays in flight until its answer is saved: with the store a write is a request, and a
// sweep in between would otherwise mark a fetched draft failed.
async function fill(draftId: string, href: string, fetchMeta: (url: string) => Promise<PageMeta>): Promise<void> {
  inFlight.add(draftId)
  try {
    const meta = await fetchMeta(href)
    const fields = meta.ok ? { title: meta.title, ocrText: meta.summary, fetchStatus: 'done' as const } : { fetchStatus: 'failed' as const }
    await updateDraftIfExists(draftId, fields)
  } finally {
    inFlight.delete(draftId)
  }
}

// Marks link drafts left waiting by an earlier visit as failed; returns how many it changed.
export async function failInterruptedFetch(): Promise<number> {
  const stale = (await listDrafts()).filter((draft) => draft.fetchStatus === 'pending' && !inFlight.has(draft.id))
  await Promise.all(stale.map((draft) => updateDraftIfExists(draft.id, { fetchStatus: 'failed' })))
  return stale.length
}
