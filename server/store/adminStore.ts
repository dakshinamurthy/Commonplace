import type { Store } from './database.ts'
import { type Attachment, type Draft, writeAttachment, writeDraft } from './draftsStore.ts'
import { type Note, writeNote } from './notesStore.ts'
import { TABLES } from './schema.ts'

export type Link = { fromId: string; toId: string; reason: string; createdAt: string }
export type BrowserData = { notes: Note[]; drafts: Draft[]; links: Link[]; attachments: Attachment[] }

const IMPORTED = 'imported_from_browser_at'

// Delete all data: every table emptied in one transaction, so nothing is left half deleted.
export function deleteAll(store: Store): Promise<{ ok: true }> {
  return store.transaction(async (tx) => {
    for (const table of TABLES) await tx.run(`DELETE FROM ${table}`)
    return { ok: true as const }
  })
}

// How many drafts, images and notes the store holds: what the end-to-end tests check after an action.
export function counts(store: Store): Promise<{ drafts: number; attachments: number; notes: number }> {
  return store.transaction(async (tx) => {
    const row = await tx.first('SELECT (SELECT count(*) FROM draft) AS drafts, (SELECT count(*) FROM attachment) AS attachments, (SELECT count(*) FROM note) AS notes')
    return { drafts: Number(row?.drafts), attachments: Number(row?.attachments), notes: Number(row?.notes) }
  })
}

export function importStatus(store: Store): Promise<{ imported: boolean }> {
  return store.transaction(async (tx) => ({ imported: Boolean(await tx.first('SELECT 1 FROM meta WHERE key = $1', [IMPORTED])) }))
}

// The one-time move of the notes the browser kept in IndexedDB before the store existed. It runs
// once: the marker is written in the same transaction, and a second call changes nothing.
export function importBrowserData(store: Store, data: BrowserData): Promise<{ imported: boolean }> {
  return store.transaction(async (tx) => {
    if (await tx.first('SELECT 1 FROM meta WHERE key = $1', [IMPORTED])) return { imported: false }
    for (const attachment of data.attachments) await writeAttachment(tx, attachment)
    // What moves over from the browser arrives unread (DoD-1).
    for (const draft of data.drafts) await writeDraft(tx, { ...draft, read: false })
    for (const note of data.notes) await writeNote(tx, { ...note, read: false })
    for (const link of data.links) {
      await tx.run('INSERT OR REPLACE INTO note_link VALUES ($1, $2, $3, $4::TIMESTAMPTZ)', [link.fromId, link.toId, link.reason, link.createdAt])
    }
    await tx.run('INSERT INTO meta VALUES ($1, $2)', [IMPORTED, new Date().toISOString()])
    return { imported: true }
  })
}
