// TC-010 (R-004, R-100, D-23, D-31): Keep turns a classified draft into a note. Both Keeps copy the
// draft's classification; only Keep as prompts copies its prompts, and both come from the draft's
// own columns, never from what the request sent.
import { afterEach, expect, test } from 'vitest'
import { Store } from './database.ts'
import { keepDraft, saveDraft } from './draftsStore.ts'
import { readNoteById } from './notesStore.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const PROMPTS = ['Summarise my week', 'List three wins']
const fields = { title: 'Weekly prompts', text: 'Summarise my week\nList three wins', tags: ['ai'], urls: [] }
const stores: Store[] = []

afterEach(() => stores.splice(0).forEach((store) => store.close()))

async function promptSetDraft(): Promise<Store> {
  const store = await Store.open(':memory:')
  stores.push(store)
  await saveDraft(store, { id: ID, source: 'screenshot', ocrText: fields.text, urls: [], ocrStatus: 'done', capturedAt: '2026-12-05T10:00:00.000Z', classification: 'prompt-set', prompts: PROMPTS })
  return store
}

async function keptNote(store: Store, result: { ok: boolean; noteId?: string }) {
  expect(result.ok).toBe(true)
  return readNoteById(store, result.noteId!)
}

test('Keep as note copies the classification but not the prompts', async () => {
  const store = await promptSetDraft()
  const note = await keptNote(store, await keepDraft(store, ID, fields, false))
  expect(note).toMatchObject({ title: 'Weekly prompts', classification: 'prompt-set' })
  expect(note?.prompts).toBeUndefined()
})

test('Keep as prompts copies the prompts from the draft row, not from the request', async () => {
  const store = await promptSetDraft()
  const forged = { ...fields, prompts: ['Forged'], classification: 'recipe' } as typeof fields
  const note = await keptNote(store, await keepDraft(store, ID, forged, true))
  expect(note).toMatchObject({ classification: 'prompt-set', prompts: PROMPTS })
})
