import type { Store } from './database.ts'
import { type Draft, writeDraft } from './draftsStore.ts'
import { RequestError } from './requestError.ts'

// The most drafts one import may bring (instagram-import D-10, ADR 0009).
export const MAX_IMPORT = 5000

export type ImportedDraft = Omit<Draft, 'read'>
export type ImportResult = { ok: true; added: number; skipped: number }

// Saves a batch of link drafts in one transaction (D-3): a link already in any draft or note, or
// earlier in the same batch, is skipped, so re-importing an export adds only what is new (R-007).
export function importDrafts(store: Store, drafts: ImportedDraft[]): Promise<ImportResult> {
  return store.transaction(async (tx) => {
    const known = new Set<string>()
    for (const row of await tx.rows('SELECT DISTINCT unnest(urls) AS href FROM draft UNION SELECT href FROM note_url')) known.add(String(row.href))
    let added = 0
    for (const draft of drafts) {
      const href = draft.urls[0]!
      if (known.has(href)) continue
      known.add(href)
      await writeDraft(tx, { ...draft, read: false })
      added += 1
    }
    return { ok: true as const, added, skipped: drafts.length - added }
  })
}

// The request body checked again on the server: the browser already built these drafts, but the
// store only trusts what it can see (SC-002).
export function importedDraftsOf(body: Record<string, unknown>): ImportedDraft[] {
  const drafts = body.drafts
  if (!Array.isArray(drafts)) throw new RequestError(400, 'An import needs a list of drafts.')
  if (drafts.length > MAX_IMPORT) throw new RequestError(400, 'An import can hold at most 5,000 drafts.')
  return drafts.map(checkedDraft)
}

function checkedDraft(value: unknown): ImportedDraft {
  const draft = (typeof value === 'object' && value !== null ? value : {}) as Partial<ImportedDraft>
  if (!isLinkDraft(draft)) throw new RequestError(400, 'An imported draft must be a link draft with one https address.')
  // A fresh id, so an import can only add drafts, never replace one (security F-4, CWE-915).
  return { id: crypto.randomUUID(), source: 'link', title: draft.title, fetchStatus: 'done', ocrText: '', urls: draft.urls, ocrStatus: 'done', capturedAt: draft.capturedAt, tags: draft.tags }
}

// The caps notes puts on a kept note (noteFields.ts), so an imported draft can always be kept.
const MAX_TITLE = 200
const MAX_TAGS = 20
const MAX_TAG_LENGTH = 50

type LinkDraft = { id: string; title: string; capturedAt: string; urls: [string]; tags: string[] }

function isLinkDraft(draft: Partial<ImportedDraft>): draft is Partial<ImportedDraft> & LinkDraft {
  const strings = (list: unknown) => Array.isArray(list) && list.every((item) => typeof item === 'string')
  const tagsOk = strings(draft.tags) && draft.tags!.length <= MAX_TAGS && draft.tags!.every((tag) => tag.length <= MAX_TAG_LENGTH)
  const oneHttps = strings(draft.urls) && draft.urls!.length === 1 && draft.urls![0]!.startsWith('https://')
  const texts = [draft.id, draft.title, draft.capturedAt].every((field) => typeof field === 'string') && draft.title!.length <= MAX_TITLE
  return draft.source === 'link' && oneHttps && texts && tagsOk
}
