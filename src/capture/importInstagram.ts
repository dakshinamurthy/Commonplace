import { importDrafts } from '../notes'
import { parseCollections, parseSaved, toDraft } from './instagram/parseSaved'
import { notAnExport, readExport } from './instagram/readExport'

export type ImportInstagramResult = { ok: true; added: number; skipped: number; unreadable: number } | { ok: false; message: string }

export const MAX_ITEMS = 5000
const TOO_MANY = 'This export has more than 5,000 saved items, more than one import can take.'

// + New › Saved on Instagram (instagram-import R-002–R-010): reads the export in the browser,
// turns each saved item into a link draft and saves them in one batch. The store skips links
// already in Commonplace, so the counts say what was new.
export async function importInstagram(file: File): Promise<ImportInstagramResult> {
  const files = await readExport(file)
  if (!files.ok) return files
  const parsed = parseSaved(files.saved)
  if (!parsed.ok || parsed.items.length === 0) return { ok: false, message: notAnExport(file.name) }
  if (parsed.items.length > MAX_ITEMS) return { ok: false, message: TOO_MANY }
  const collections = parseCollections(files.collections)
  const capturedAt = new Date().toISOString()
  const drafts = parsed.items.map((item) => toDraft({ ...item, collection: collections.get(item.url) }, capturedAt))
  const saved = await importDrafts(drafts)
  if (!saved.ok) return saved
  return { ok: true, added: saved.added, skipped: saved.skipped, unreadable: parsed.unreadable }
}
