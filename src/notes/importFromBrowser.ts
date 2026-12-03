import { openDB } from 'idb'
import { base64Of, store } from './api'
import { type Attachment, type Draft, type Note, sourceOf } from './types'

const OLD_DATABASE = 'commonplace'
const STORES = ['notes', 'drafts', 'links', 'attachments'] as const

// The one-time move of notes kept in the browser (IndexedDB) before the DuckDB store. It only
// reads the old database, never writes it, and the store refuses a second import. An absent old
// database is checked first, because opening one that does not exist would create it.
export async function importFromBrowserOnce(): Promise<void> {
  const { imported } = await store<{ imported: boolean }>('GET', '/import')
  if (imported) return
  const names = (await indexedDB.databases()).map((database) => database.name)
  const data = names.includes(OLD_DATABASE) ? await readOldDatabase() : { notes: [], drafts: [], links: [], attachments: [] }
  await store('POST', '/import', data)
}

async function readOldDatabase() {
  const db = await openDB(OLD_DATABASE)
  const present = STORES.filter((name) => db.objectStoreNames.contains(name))
  const [notes, drafts, links, attachments] = await Promise.all(STORES.map((name) => (present.includes(name) ? db.getAll(name) : [])))
  db.close()
  const images = await Promise.all((attachments as Attachment[]).map(async (image) => ({ id: image.id, mime: image.mime, base64: await base64Of(image.data) })))
  // Records from before links existed have no `source`; the store needs one.
  const withSource = <T extends Note | Draft>(record: T): T => ({ ...record, source: sourceOf(record) })
  return { notes: (notes as Note[]).map(withSource), drafts: (drafts as Draft[]).map(withSource), links, attachments: images }
}
