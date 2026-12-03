// The read flag in the store: what starts unread, what starts read, and that it lasts. Uses real
// DuckDB files, so the migration of a store made before the flag is tried on the real thing.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { importBrowserData } from './adminStore.ts'
import { Store } from './database.ts'
import { keepDraft, listDrafts, saveDraft, setDraftRead } from './draftsStore.ts'
import { readNoteById, setNoteRead } from './notesStore.ts'
import { SCHEMA } from './schema.ts'

const NOW = '2026-12-03T10:00:00.000Z'
const EDITS = { title: 'Kept', text: '', tags: [], urls: [] }
let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'commonplace-read-'))
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

// The schema as it was before the read flag: everything up to the migration.
const OLD_SCHEMA = SCHEMA.slice(0, SCHEMA.indexOf('-- Read and unread'))

async function oldStoreFile(): Promise<string> {
  const path = join(folder, 'old.duckdb')
  const instance = await DuckDBInstance.create(path)
  const connection = await instance.connect()
  await connection.run(OLD_SCHEMA)
  await connection.run(`INSERT INTO note VALUES ('old-note', 'Old', '', 'link', NULL, '${NOW}', '${NOW}')`)
  await connection.run(`INSERT INTO draft VALUES ('old-draft', 'link', NULL, 'Old draft', 'done', '', 'done', ['https://example.com/'], '${NOW}')`)
  connection.closeSync()
  instance.closeSync()
  return path
}

function aDraft(id: string) {
  return { id, source: 'link' as const, ocrText: '', urls: ['https://example.com/a'], ocrStatus: 'done' as const, capturedAt: NOW }
}

test('notes and drafts made before the flag start read (DoD-6)', async () => {
  const store = await Store.open(await oldStoreFile())
  expect((await readNoteById(store, 'old-note'))?.read).toBe(true)
  expect((await listDrafts(store))[0]?.read).toBe(true)
  store.close()
})

test('a new draft and the note kept from it start unread (DoD-1)', async () => {
  const store = await Store.open(':memory:')
  await saveDraft(store, aDraft('d1'))
  expect((await listDrafts(store))[0]?.read).toBe(false)
  const kept = await keepDraft(store, 'd1', EDITS)
  if (!kept.ok) throw new Error(kept.message)
  expect((await readNoteById(store, kept.noteId))?.read).toBe(false)
  store.close()
})

test('a note moved over from the browser starts unread (DoD-1)', async () => {
  const store = await Store.open(':memory:')
  const note = { id: 'moved', title: 'Moved', text: '', tags: [], urls: [], source: 'link' as const, capturedAt: NOW, updatedAt: NOW, read: true }
  await importBrowserData(store, { notes: [note], drafts: [], links: [], attachments: [] })
  expect((await readNoteById(store, 'moved'))?.read).toBe(false)
  store.close()
})

test('the flag can be set both ways, and survives a store restart (DoD-3, DoD-5)', async () => {
  const path = join(folder, 'restart.duckdb')
  let store = await Store.open(path)
  await saveDraft(store, aDraft('d1'))
  const kept = await keepDraft(store, 'd1', EDITS)
  if (!kept.ok) throw new Error(kept.message)
  await saveDraft(store, aDraft('d2'))
  expect(await setNoteRead(store, kept.noteId, true)).toEqual({ ok: true })
  expect(await setNoteRead(store, kept.noteId, false)).toEqual({ ok: true })
  expect(await setDraftRead(store, 'd2', true)).toBe(true)
  store.close()

  store = await Store.open(path)
  expect((await readNoteById(store, kept.noteId))?.read).toBe(false)
  expect((await listDrafts(store)).find((draft) => draft.id === 'd2')?.read).toBe(true)
  store.close()
})

test('marking a missing note or draft says so and changes nothing', async () => {
  const store = await Store.open(':memory:')
  expect(await setNoteRead(store, 'nowhere', true)).toMatchObject({ ok: false, reason: 'missing' })
  expect(await setDraftRead(store, 'nowhere', true)).toBe(false)
  store.close()
})
