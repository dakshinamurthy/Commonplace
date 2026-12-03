import { openDB } from 'idb'
import { base64Of, store } from './api'
import { type Attachment, type Draft, type Note, sourceOf } from './types'

const OLD_DATABASE = 'commonplace'
const STORES = ['notes', 'drafts', 'links', 'attachments'] as const

// The one-time move of notes kept in the browser (IndexedDB) before the DuckDB store. It only
// reads the old database, never writes it, and the store refuses a second import. An absent old
// database is checked first, because opening one that does not exist would create it.
export async function importFromBrowserOnce(): Promise<void> {
  try {
    const { imported } = await store<{ imported: boolean }>('GET', '/import')
    if (imported) return
    const names = (await indexedDB.databases()).map((database) => database.name)
    const data = names.includes(OLD_DATABASE) ? await readOldDatabase() : { notes: [], drafts: [], links: [], attachments: [] }
    await store('POST', '/import', data)
  } catch (cause) {
    throw new ImportFailedError(cause)
  }
}

// Raised when the move fails, so the app says so instead of opening empty. The browser copy is
// untouched, so nothing is lost and the next load tries again.
export class ImportFailedError extends Error {
  constructor(cause: unknown) {
    super('The notes kept in this browser could not be moved to the store.', { cause })
    this.name = 'ImportFailedError'
  }
}

// Delete all removes the browser copy too, so no deleted note can come back from it. Resolves
// false when another tab holds the database open: then nothing is deleted.
export function deleteBrowserData(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(OLD_DATABASE)
    request.onsuccess = () => resolve(true)
    request.onblocked = () => resolve(false)
    request.onerror = () => reject(request.error ?? new Error('The browser data could not be deleted.'))
  })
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
