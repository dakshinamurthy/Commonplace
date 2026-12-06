// Folder watch in the store: a file is read once (DoD-4), its note starts unread, and stores made
// before markdown notes are rebuilt to take them. Real DuckDB files, so the migration is real.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { counts, deleteAll } from './adminStore.ts'
import { Store } from './database.ts'
import { addFolderFile, type FolderFileRequest, newPaths } from './folderStore.ts'
import { applyClassification, claimWaiting } from './classify.ts'
import { discardDraft, listDrafts } from './draftsStore.ts'
import { listNotes, readNoteById, writeNote } from './notesStore.ts'
import { SCHEMA } from './schema.ts'

const NOW = '2026-12-03T10:00:00.000Z'
let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'commonplace-folder-'))
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

function markdownFile(path: string): FolderFileRequest {
  return { path, note: { title: 'Reading list', text: '# Reading list\nhttps://duckdb.org/', tags: [], urls: ['https://duckdb.org/'], source: 'markdown' } }
}

function screenshotFile(path: string): FolderFileRequest {
  return { path, note: { title: 'shot.png', text: '', tags: [], urls: [], source: 'screenshot' }, image: { mime: 'image/png', data: Buffer.from([0x89, 0x50]) } }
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
  const { noteId } = await addFolderFile(store, markdownFile('folder-1/list.md'))
  expect(await addFolderFile(store, markdownFile('folder-1/list.md'))).toEqual({})
  const notes = await listNotes(store)
  expect(notes.map((note) => [note.id, note.source, note.read])).toEqual([[noteId, 'markdown', false]])
  expect(notes[0]?.urls).toEqual(['https://duckdb.org/'])
  store.close()
})

test('an image lands in the inbox as an unread screenshot draft waiting for OCR, as an upload does', async () => {
  const store = await Store.open(':memory:')
  const { draftId, noteId } = await addFolderFile(store, screenshotFile('folder-1/shot.png'))
  expect(noteId).toBeUndefined()
  expect(await listNotes(store)).toEqual([])
  expect(await listDrafts(store)).toMatchObject([{ id: draftId, source: 'screenshot', ocrStatus: 'pending', ocrText: '', read: false }])
  expect(await addFolderFile(store, screenshotFile('folder-1/shot.png'))).toEqual({})
  store.close()
})

test('the store makes the ids, so a folder file cannot overwrite another note', async () => {
  const store = await Store.open(':memory:')
  await store.transaction((tx) => writeNote(tx, { id: 'kept', title: 'Kept', text: '', tags: [], urls: [], source: 'link', capturedAt: NOW, updatedAt: NOW, read: true }))
  const sneaky = { ...markdownFile('folder-1/x.md'), note: { ...markdownFile('x').note, id: 'kept' } } as FolderFileRequest
  const { noteId } = await addFolderFile(store, sneaky)
  expect(noteId).not.toBe('kept')
  expect((await readNoteById(store, 'kept'))?.title).toBe('Kept')
  store.close()
})

function digestFile(path: string, links: FolderFileRequest['links']): FolderFileRequest {
  return { path, note: { title: 'digest', text: '', tags: [], urls: [], source: 'markdown' }, links }
}

test('a digest file lands in the inbox as one unread link draft per article, and is read once', async () => {
  const store = await Store.open(':memory:')
  const links = [
    { url: 'https://cursor.com/changelog/2-1', title: 'Cursor 2.1', summary: 'plan mode', tags: ['cursor', 'ai-coding'] },
    { url: 'https://www.langchain.com/blog/x', title: 'Context engineering', summary: '', tags: [] },
  ]
  const { draftIds } = await addFolderFile(store, digestFile('folder-1/tech-digest-2026-12-04.md', links))
  expect(draftIds).toHaveLength(2)
  expect(await listNotes(store)).toEqual([])
  const drafts = await listDrafts(store)
  expect(drafts.map(({ source, title, urls, ocrText, fetchStatus, read, tags }) => ({ source, title, urls, ocrText, fetchStatus, read, tags }))).toEqual(
    expect.arrayContaining([
      { source: 'link', title: 'Cursor 2.1', urls: ['https://cursor.com/changelog/2-1'], ocrText: 'plan mode', fetchStatus: 'done', read: false, tags: ['cursor', 'ai-coding'] },
      { source: 'link', title: 'Context engineering', urls: ['https://www.langchain.com/blog/x'], ocrText: '', fetchStatus: 'done', read: false, tags: [] },
    ]),
  )
  expect(await addFolderFile(store, digestFile('folder-1/tech-digest-2026-12-04.md', links))).toEqual({})
  store.close()
})

describe('what the store refuses in a digest', () => {
  const link = { url: 'https://a.org/x', title: 'A', summary: '', tags: [] as string[] }
  const refusals: [string, FolderFileRequest][] = [
    ['no articles', digestFile('p', [])],
    ['more than 50 articles', digestFile('p', Array.from({ length: 51 }, () => link))],
    ['an address that is not http(s)', digestFile('p', [{ ...link, url: 'javascript:alert(1)' }])],
    ['an empty title', digestFile('p', [{ ...link, title: ' ' }])],
    ['a title over 200 characters', digestFile('p', [{ ...link, title: 'x'.repeat(201) }])],
    ['more than 5 tags', digestFile('p', [{ ...link, tags: ['a', 'b', 'c', 'd', 'e', 'f'] }])],
    ['an empty tag', digestFile('p', [{ ...link, tags: [' '] }])],
    ['a screenshot with articles', { ...screenshotFile('p'), links: [link] }],
  ]
  test.each(refusals)('%s', async (_, file) => {
    const store = await Store.open(':memory:')
    await expect(addFolderFile(store, file)).rejects.toMatchObject({ status: 400 })
    expect(await listDrafts(store)).toEqual([])
    expect(await newPaths(store, ['p'])).toEqual(['p'])
    store.close()
  })
})

describe('what the store refuses', () => {
  const refusals: [string, FolderFileRequest][] = [
    ['a link note', { ...markdownFile('p'), note: { ...markdownFile('p').note, source: 'link' as never } }],
    ['a title over 200 characters', { ...markdownFile('p'), note: { ...markdownFile('p').note, title: 'x'.repeat(201) } }],
    ['a URL that is not http(s)', { ...markdownFile('p'), note: { ...markdownFile('p').note, urls: ['javascript:alert(1)'] } }],
    ['URLs that are not a list', { ...markdownFile('p'), note: { ...markdownFile('p').note, urls: 'https://x.org' as never } }],
    ['a screenshot without its image', { ...screenshotFile('p'), image: undefined }],
    ['a markdown note with an image', { ...markdownFile('p'), image: screenshotFile('p').image }],
    ['an image that is not PNG, JPEG or WebP', { ...screenshotFile('p'), image: { mime: 'text/html', data: Buffer.from('<b>') } }],
    ['an empty path', markdownFile('')],
  ]
  test.each(refusals)('%s', async (_, file) => {
    const store = await Store.open(':memory:')
    await expect(addFolderFile(store, file)).rejects.toMatchObject({ status: 400 })
    expect((await counts(store)).notes).toBe(0)
    expect(await newPaths(store, ['p'])).toEqual(['p'])
    store.close()
  })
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
  await addFolderFile(store, markdownFile('Notes/list.md'))
  await deleteAll(store)
  expect((await counts(store)).notes).toBe(0)
  expect(await newPaths(store, ['Notes/list.md'])).toEqual([])
  store.close()
})

test('a store made before folder watch takes markdown notes and keeps its own', async () => {
  const path = await storeBeforeFolderWatch()
  let store = await Store.open(path)
  const { noteId } = await addFolderFile(store, markdownFile('Notes/list.md'))
  expect((await readNoteById(store, 'old'))?.read).toBe(false)
  store.close()

  store = await Store.open(path) // a second start finds nothing left to rebuild
  expect((await listNotes(store)).map((note) => note.id).sort()).toEqual([noteId, 'old'].sort())
  store.close()
})

// TC-021 (D-5, D-17): a folder image whose draft is discarded or Ignored leaves its path recorded
// with no note, so the next Sync does not read the file again and nothing points at a gone draft.
describe('a folder draft that ends without a note', () => {
  async function folderNoteId(store: Store, path: string): Promise<unknown> {
    return store.transaction(async (tx) => (await tx.first('SELECT note_id FROM folder_file WHERE path = $1', [path]))?.note_id)
  }

  test('discarded: its note_id is NULL and the path is not read again', async () => {
    const store = await Store.open(':memory:')
    const { draftId } = await addFolderFile(store, screenshotFile('folder-1/blank.png'))
    await discardDraft(store, draftId!)
    expect(await folderNoteId(store, 'folder-1/blank.png')).toBeNull()
    expect(await newPaths(store, ['folder-1/blank.png'])).toEqual([])
  })

  test('Ignored as unsafe: its note_id is NULL and the path is not read again', async () => {
    const store = await Store.open(':memory:')
    const { draftId } = await addFolderFile(store, screenshotFile('folder-1/odd.png'))
    await store.transaction((tx) => tx.run("UPDATE draft SET classification = 'waiting' WHERE id = $1", [draftId!]))
    await claimWaiting(store, draftId!, 'job-1')
    expect(await applyClassification(store, draftId!, { classification: 'ignored', prompts: [] }, 'job-1')).toBe(true)
    expect(await folderNoteId(store, 'folder-1/odd.png')).toBeNull()
    expect(await newPaths(store, ['folder-1/odd.png'])).toEqual([])
  })
})
