// The batch import of link drafts (instagram-import D-3, D-5): what it skips, what it refuses,
// and that draft tags last. Real in-memory DuckDB.
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Store } from './database.ts'
import { keepDraft, listDrafts, saveDraft } from './draftsStore.ts'
import { importDrafts, importedDraftsOf } from './importDrafts.ts'

const NOW = '2026-12-04T10:00:00.000Z'
let store: Store

beforeEach(async () => {
  store = await Store.open(':memory:')
})

afterEach(() => store.close())

function linkDraft(id: string, href: string, tags: string[] = []) {
  return { id, source: 'link' as const, title: `＠a · reel · saved 4 Mar`, fetchStatus: 'done' as const, ocrText: '', urls: [href], ocrStatus: 'done' as const, capturedAt: NOW, tags }
}

const REEL = (code: string) => `https://www.instagram.com/reel/${code}/`

test('UT-10: skips links already in a draft or a note, and repeats within the batch', async () => {
  await saveDraft(store, linkDraft('in-inbox', REEL('A')))
  await saveDraft(store, linkDraft('to-keep', REEL('B')))
  await keepDraft(store, 'to-keep', { title: 'Kept', text: '', tags: [], urls: [REEL('B')] })

  const result = await importDrafts(store, [linkDraft('1', REEL('A')), linkDraft('2', REEL('B')), linkDraft('3', REEL('C')), linkDraft('4', REEL('C'))])

  expect(result).toEqual({ ok: true, added: 1, skipped: 3 })
  const urls = (await listDrafts(store)).map((draft) => draft.urls[0])
  expect(urls.sort()).toEqual([REEL('A'), REEL('C')])
})

test('UT-10: imported drafts arrive unread with their title and tags', async () => {
  await importDrafts(store, [linkDraft('1', REEL('A'), ['slowfoodsunday', 'Recipes', 'category:Recipes'])])
  const [draft] = await listDrafts(store)
  expect(draft).toMatchObject({ read: false, title: '＠a · reel · saved 4 Mar', fetchStatus: 'done', tags: ['slowfoodsunday', 'Recipes', 'category:Recipes'] })
})

test('UT-11: refuses more than 5,000 drafts, non-link drafts and non-https links', () => {
  const many = Array.from({ length: 5001 }, (_, i) => linkDraft(String(i), REEL(String(i))))
  expect(() => importedDraftsOf({ drafts: many })).toThrow(/5,000/)
  expect(() => importedDraftsOf({ drafts: [{ ...linkDraft('1', REEL('A')), source: 'screenshot' }] })).toThrow()
  expect(() => importedDraftsOf({ drafts: [linkDraft('1', 'http://www.instagram.com/reel/A/')] })).toThrow()
  expect(() => importedDraftsOf({ drafts: 'nope' })).toThrow()
  expect(() => importedDraftsOf({ drafts: [null] })).toThrow(/link draft/)
  expect(importedDraftsOf({ drafts: [linkDraft('1', REEL('A'))] })).toHaveLength(1)
})

test('UT-12: a draft saved without tags reads back with none', async () => {
  await saveDraft(store, { id: 'plain', source: 'link', ocrText: '', urls: [REEL('Z')], ocrStatus: 'done', capturedAt: NOW })
  expect((await listDrafts(store))[0]?.tags).toEqual([])
})

test('SEC-04: an import never replaces an existing draft, whatever id it sends', async () => {
  await saveDraft(store, linkDraft('existing', REEL('A')))
  await importDrafts(store, importedDraftsOf({ drafts: [linkDraft('existing', REEL('B'))] }))
  const urls = (await listDrafts(store)).map((draft) => draft.urls[0]).sort()
  expect(urls).toEqual([REEL('A'), REEL('B')])
})

test('SEC-04: refuses oversized titles and tags', () => {
  expect(() => importedDraftsOf({ drafts: [{ ...linkDraft('1', REEL('A')), title: 'x'.repeat(201) }] })).toThrow()
  expect(() => importedDraftsOf({ drafts: [linkDraft('1', REEL('A'), ['x'.repeat(51)])] })).toThrow()
  expect(() => importedDraftsOf({ drafts: [linkDraft('1', REEL('A'), Array.from({ length: 21 }, (_, i) => `t${i}`))] })).toThrow()
})
