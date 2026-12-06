// TC-SEC-04 (R-012, D-31, security F-3, F-7): only the server writes a classification. Every
// draft or note writer picks named fields, so `classification` and `prompts` in a body are never
// written, and an answer lands only for the job that claimed the draft.
import { afterEach, expect, test, vi } from 'vitest'
import type { Claude } from './claude.ts'
import { applyClassification, readClassifications, startClassifying } from './classify.ts'
import { ClassifyQueue } from './classifyQueue.ts'
import { Store } from './database.ts'
import { readDraftById, saveDraft } from './draftsStore.ts'
import { readNoteById } from './notesStore.ts'
import { findRoute } from './routes.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const NOW = '2026-12-05T10:00:00.000Z'
const FORGED = { classification: 'recipe', prompts: ['forged prompt'] }
const stores: Store[] = []

afterEach(() => stores.splice(0).forEach((store) => store.close()))

async function openStore(): Promise<Store> {
  const store = await Store.open(':memory:')
  stores.push(store)
  return store
}

async function screenshotDraft(store: Store, classification?: 'not-classified') {
  await saveDraft(store, { id: ID, source: 'screenshot', ocrText: 'Some text', urls: [], ocrStatus: 'done', capturedAt: NOW, classification })
}

function call(store: Store, method: string, path: string, body: Record<string, unknown>) {
  const found = findRoute(method, `/api/store${path}`)!
  return found.handle(store, found.params, body, new URLSearchParams())
}

test('POST /drafts does not write a classification or prompts from the body', async () => {
  const store = await openStore()
  const draft = { id: ID, source: 'screenshot', ocrText: 'x', urls: [], ocrStatus: 'done', capturedAt: NOW, ...FORGED }
  await call(store, 'POST', '/drafts', { draft })
  const saved = await readDraftById(store, ID)
  expect(saved).toBeDefined()
  expect(saved).not.toHaveProperty('classification')
  expect(saved).not.toHaveProperty('prompts')
})

test('POST /drafts/import does not write a classification or prompts from the body', async () => {
  const store = await openStore()
  const draft = { id: ID, source: 'link', title: 'A link', urls: ['https://example.com/a'], capturedAt: NOW, tags: [], ...FORGED }
  await call(store, 'POST', '/drafts/import', { drafts: [draft] })
  const rows = await store.transaction((tx) => tx.rows('SELECT classification, prompts FROM draft'))
  expect(rows).toEqual([{ classification: null, prompts: null }])
})

test('PATCH /drafts/:id writes OCR fields but not a classification or prompts', async () => {
  const store = await openStore()
  await screenshotDraft(store)
  await call(store, 'PATCH', `/drafts/${ID}`, { fields: { ocrText: 'New text', ...FORGED } })
  const saved = await readDraftById(store, ID)
  expect(saved).toMatchObject({ ocrText: 'New text' })
  expect(saved).not.toHaveProperty('classification')
  expect(saved).not.toHaveProperty('prompts')
})

test('POST /drafts/:id/keep copies the draft columns, never the body fields', async () => {
  const store = await openStore()
  await screenshotDraft(store, 'not-classified')
  const kept = (await call(store, 'POST', `/drafts/${ID}/keep`, { fields: { title: 'T', text: 'Some text', tags: [], urls: [], ...FORGED }, asPrompts: true })) as { noteId: string }
  const note = await readNoteById(store, kept.noteId)
  expect(note).toMatchObject({ title: 'T', classification: 'not-classified' })
  expect(note).not.toHaveProperty('prompts')
})

// The check/use gap (F-7): a draft marked classifying by anything but the queue's own claim keeps no answer.
test('applyClassification ignores a draft no job claimed, even when it reads classifying', async () => {
  const store = await openStore()
  await saveDraft(store, { id: ID, source: 'screenshot', ocrText: 'x', urls: [], ocrStatus: 'done', capturedAt: NOW, classification: 'classifying' })
  await applyClassification(store, ID, { classification: 'recipe', prompts: [] }, 'any-token')
  expect(await readClassifications(store, [ID])).toEqual({ [ID]: 'classifying' })
})

test('a stale job cannot write over the job that claimed the draft after it', async () => {
  const store = await openStore()
  await screenshotDraft(store)
  let finish: (printed: string) => void = () => undefined
  const queue = new ClassifyQueue(vi.fn<Claude>(() => new Promise((resolve) => (finish = resolve))), { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ID)
  await vi.waitFor(async () => expect(await readClassifications(store, [ID])).toEqual({ [ID]: 'classifying' }))
  await applyClassification(store, ID, { classification: 'recipe', prompts: [] }, 'stale-token')
  expect(await readClassifications(store, [ID])).toEqual({ [ID]: 'classifying' })
  finish(JSON.stringify({ structured_output: { type: 'content', prompts: [], title: 'T', tags: ['news'] } }))
  await vi.waitFor(async () => expect(await readClassifications(store, [ID])).toEqual({ [ID]: 'content' }))
})
