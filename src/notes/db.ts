import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { Attachment, Draft, Note } from './types'

// Four stores (D-3). `links` is created now so later tasks need no schema upgrade; backlinks are
// derived from it, never stored (D-10).
interface CommonplaceDb extends DBSchema {
  drafts: { key: string; value: Draft }
  notes: { key: string; value: Note }
  links: {
    key: [string, string]
    value: { fromId: string; toId: string; reason: string; createdAt: string }
    indexes: { toId: string }
  }
  attachments: { key: string; value: Attachment }
}

export type Db = IDBPDatabase<CommonplaceDb>

const DB_NAME = 'commonplace'
const DB_VERSION = 3

let opened: Promise<Db> | undefined

// The standalone demo sets its own name, so it never shares a database with a served app (M-11, D-13).
function dbName(): string {
  return import.meta.env.VITE_DB_NAME ?? DB_NAME
}

// The name of the database this build stores in, for Delete all to remove exactly that one.
export function databaseName(): string {
  return dbName()
}

// One connection per tab, opened on first use. When the database is deleted or upgraded from
// another tab (Delete all), this tab closes its connection so it never blocks that tab (M-11); the
// next read opens the database again.
export function getDb(): Promise<Db> {
  opened ??= openDB<CommonplaceDb>(dbName(), DB_VERSION, { upgrade: createStores, blocking: () => void closeDb() })
  return opened
}

// Closes the connection so the database can be deleted or replaced (tests, and Delete all later).
export async function closeDb(): Promise<void> {
  const db = await opened
  opened = undefined
  db?.close()
}

// Version 1 made the four stores. Versions 2 and 3 briefly held recipes in the browser; recipes
// moved to disk (2026-12-04), and a database can't go back a version, so 3 stays with nothing new.
function createStores(db: Db, oldVersion: number): void {
  if (oldVersion < 1) createFirstStores(db)
}

function createFirstStores(db: Db): void {
  db.createObjectStore('drafts', { keyPath: 'id' })
  db.createObjectStore('notes', { keyPath: 'id' })
  db.createObjectStore('attachments', { keyPath: 'id' })
  const links = db.createObjectStore('links', { keyPath: ['fromId', 'toId'] })
  links.createIndex('toId', 'toId')
}
