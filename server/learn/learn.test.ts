// Ask and Learn against a real DuckDB store and the stand-in Claude (e2e/fixtures/fake-claude.mjs,
// set by vite.config.ts): retrieval, "No results found" without a run, background generation and
// the Library's progress and tags.
import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { claudeCli, type Claude } from '../store/claude.ts'
import { Store } from '../store/database.ts'
import { writeNote } from '../store/notesStore.ts'
import { askCollection, startLearning } from './learn.ts'
import { failInterrupted, listLearning, readLearning, updateLearning } from './learnStore.ts'
import { retrieveNotes } from './retrieve.ts'

const NOW = '2026-12-07T10:00:00.000Z'
let folder: string
let store: Store

const note = (id: string, title: string, text: string, tags: string[] = []) => ({ id, title, text, tags, urls: [], source: 'markdown' as const, capturedAt: NOW, updatedAt: NOW, read: true })

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'commonplace-learn-'))
  store = await Store.open(join(folder, 'learn.duckdb'))
  await store.transaction(async (tx) => {
    await writeNote(tx, note('n-spaced', 'Spaced repetition', 'Review at growing intervals so memory lasts.', ['learning']))
    await writeNote(tx, note('n-retrieval', 'Retrieval practice', 'Testing yourself strengthens memory more than re-reading.'))
    await writeNote(tx, note('n-anchor', 'Anchoring', 'The first number in a negotiation pulls the deal towards it.'))
  })
})

afterEach(() => {
  store.close()
  rmSync(folder, { recursive: true, force: true })
})

test('retrieval ranks the notes that share the most words with the question, and finds none for an unknown topic', async () => {
  expect((await retrieveNotes(store, 'how does memory work')).map((n) => n.id)).toEqual(expect.arrayContaining(['n-spaced', 'n-retrieval']))
  expect((await retrieveNotes(store, 'how does memory work')).map((n) => n.id)).not.toContain('n-anchor')
  expect(await retrieveNotes(store, 'quantum tunnelling')).toEqual([])
})

test('a question no note matches is "no-match" and Claude is never run', async () => {
  const claude = vi.fn<Claude>()
  expect(await askCollection(store, 'quantum tunnelling', claude)).toEqual({ kind: 'no-match' })
  expect(claude).not.toHaveBeenCalled()
})

test('an answer cites only notes it was sent, and lists them as its sources', async () => {
  const result = await askCollection(store, 'negotiation first number', claudeCli())
  expect(result.kind).toBe('answered')
  if (result.kind !== 'answered') return
  expect(result.sentences[0]!.notes).toEqual(['n-anchor'])
  expect(result.sources).toEqual([{ id: 'n-anchor', title: 'Anchoring', source: 'markdown' }])
})

test('Claude saying the notes do not cover it is "no-match"', async () => {
  expect(await askCollection(store, 'memory FAKE_NOTFOUND', claudeCli())).toEqual({ kind: 'no-match' })
})

test('a course is saved generating, then ready with its lessons and sources, in the background', async () => {
  const row = await startLearning(store, { kind: 'course', topic: 'memory', level: 'beginner' }, claudeCli())
  if (!('id' in row)) throw new Error('expected a saved course')
  expect(row).toMatchObject({ state: 'generating', status: 'to start', level: 'beginner' })
  await vi.waitFor(async () => expect((await readLearning(store, row.id))?.state).toBe('ready'), { timeout: 10_000 })
  const saved = (await readLearning(store, row.id))!
  expect(saved.steps).toBe(3)
  expect(saved.sources.map((s) => s.id)).toEqual(expect.arrayContaining(['n-spaced', 'n-retrieval']))
})

test('a deck whose sentences cite notes never sent is saved as failed, with nothing shown', async () => {
  const row = await startLearning(store, { kind: 'deck', topic: 'memory FAKE_UNCITED', level: 'advanced' }, claudeCli())
  if (!('id' in row)) throw new Error('expected a saved deck')
  await vi.waitFor(async () => expect((await readLearning(store, row.id))?.state).toBe('failed'), { timeout: 10_000 })
  expect(await readLearning(store, row.id)).toMatchObject({ failure: 'ungrounded', content: undefined })
})

test('a topic no note matches saves nothing', async () => {
  expect(await startLearning(store, { kind: 'course', topic: 'quantum', level: 'beginner' }, claudeCli())).toEqual({ kind: 'no-match' })
  expect(await listLearning(store)).toEqual([])
})

test('status, tags and progress are saved; a run cut off by a restart reads as interrupted', async () => {
  const row = await startLearning(store, { kind: 'course', topic: 'memory', level: 'intermediate' }, vi.fn<Claude>(() => new Promise(() => undefined)))
  if (!('id' in row)) throw new Error('expected a saved course')
  await failInterrupted(store)
  const updated = await updateLearning(store, row.id, { status: 'in progress', tags: ['study'], done: [0], position: 1 })
  expect(updated).toMatchObject({ state: 'failed', failure: 'interrupted', status: 'in progress', tags: ['study'], done: [0], position: 1 })
})
