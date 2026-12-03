// Folder watch in the store: a file is read once (DoD-4), its note starts unread, and stores made
// before markdown notes are rebuilt to take them. Real DuckDB files, so the migration is real.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { counts, deleteAll } from './adminStore.ts'
import { Store } from './database.ts'
import { addFolderFile, newPaths } from './folderStore.ts'
import { listNotes, readNoteById } from './notesStore.ts'
import { SCHEMA } from './schema.ts'

const NOW = '2026-12-03T10:00:00.000Z'
let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'commonplace-folder-'))
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

function markdownNote(id: string) {
  return { id, title: 'Reading list', text: '# Reading list\nhttps://duckdb.org/', tags: [], urls: ['https://duckdb.org/'], source: 'markdown' as const, capturedAt: NOW, updatedAt: NOW, read: true }
}

function screenshotFile(path: string) {
  const note = { ...markdownNote(`note-${path}`), title: 'shot.png', text: '', urls: [], source: 'screenshot' as const, attachmentId: 'img-1' }
  return { path, note, attachment: { id: 'img-1', mime: 'image/png', data: Buffer.from([0x89, 0x50]) } }
}

// A store as it was before folder watch: the note table allows only screenshots and links.
async function storeBeforeFolderWatch(): Promise<string> {
  const path = join(folder, 'old.duckdb')
  const instance = await DuckDBInstance.create(path)
  const connection = await instance.connect()
  const old = SCHEMA.replace("CHECK (source IN ('screenshot', 'link', 'markdown'))", "CHECK (source IN ('screenshot', 'link'))")
  await connection.run(old.slice(0, old.indexOf('-- Folder watch')))
  await connection.run(`INSERT INTO note (id, title, body, source, attachment_id, captured_at, updated_at, read) VALUES ('old', 'Old', '', 'link', NULL, '${NOW}', '${NOW}', false)`)
  connection.closeSync()
  instance.closeSync()
  return path
}

test('a file is read once: its note is added unread, and the same path again adds nothing (DoD-4)', async () => {
  const store = await Store.open(':memory:')
  expect(await addFolderFile(store, { path: 'Notes/list.md', note: markdownNote('m1') })).toEqual({ added: true })
  expect(await addFolderFile(store, { path: 'Notes/list.md', note: markdownNote('m2') })).toEqual({ added: false })
  const notes = await listNotes(store)
  expect(notes.map((note) => [note.id, note.source, note.read])).toEqual([['m1', 'markdown', false]])
  expect(notes[0]?.urls).toEqual(['https://duckdb.org/'])
  store.close()
})

test('only paths never read before are new', async () => {
  const store = await Store.open(':memory:')
  await addFolderFile(store, screenshotFile('Notes/shot.png'))
  expect(await newPaths(store, ['Notes/shot.png', 'Notes/list.md'])).toEqual(['Notes/list.md'])
  expect(await newPaths(store, [])).toEqual([])
  expect((await counts(store)).attachments).toBe(1)
  store.close()
})

test('Delete all keeps the record of read files, so a Sync does not bring deleted notes back', async () => {
  const store = await Store.open(':memory:')
  await addFolderFile(store, { path: 'Notes/list.md', note: markdownNote('m1') })
  await deleteAll(store)
  expect((await counts(store)).notes).toBe(0)
  expect(await newPaths(store, ['Notes/list.md'])).toEqual([])
  store.close()
})

test('a store made before folder watch takes markdown notes and keeps its own', async () => {
  const path = await storeBeforeFolderWatch()
  let store = await Store.open(path)
  expect(await addFolderFile(store, { path: 'Notes/list.md', note: markdownNote('m1') })).toEqual({ added: true })
  expect((await readNoteById(store, 'old'))?.read).toBe(false)
  store.close()

  store = await Store.open(path) // a second start finds nothing left to rebuild
  expect((await listNotes(store)).map((note) => note.id).sort()).toEqual(['m1', 'old'])
  store.close()
})
