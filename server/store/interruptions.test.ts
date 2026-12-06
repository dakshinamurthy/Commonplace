// T-008 (R-008, R-101; D-10, D-12, D-26, D-32): Keep, Discard, Delete all and restarts leave no
// classification run behind. Claude here is a gated stand-in, never a real run.
import { afterEach, expect, test, vi } from 'vitest'
import type { Claude } from './claude.ts'
import { failInterruptedClassification, readClassifications, startClassifying } from './classify.ts'
import { ClassifyQueue } from './classifyQueue.ts'
import { Store } from './database.ts'
import { readDraftById, saveDraft } from './draftsStore.ts'
import { readNoteById } from './notesStore.ts'
import { classifyQueue, findRoute } from './routes.ts'

const NOW = '2026-12-05T10:00:00.000Z'
const recipe = JSON.stringify({ structured_output: { type: 'recipe', prompts: [], title: 'Late', tags: ['late'] } })
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']
const stores: Store[] = []

afterEach(() => {
  stores.splice(0).forEach((store) => store.close())
  vi.restoreAllMocks()
})

async function storeWith(...draftIds: string[]): Promise<Store> {
  const store = await Store.open(':memory:')
  stores.push(store)
  for (const id of draftIds) await saveDraft(store, { id, source: 'screenshot', attachmentId: `img-${id}`, ocrText: `text ${id}`, urls: [], ocrStatus: 'done', capturedAt: NOW }, { id: `img-${id}`, mime: 'image/png', data: new Uint8Array([0x89]) })
  return store
}

// A Claude that answers only when the test opens its gate, and records each run's input and signal.
function gatedClaude() {
  const runs: Array<{ input: string; signal?: AbortSignal; answer: (printed: string) => void }> = []
  const claude = vi.fn<Claude>((_args, input, options) => new Promise((resolve, reject) => {
    runs.push({ input, signal: options?.signal, answer: resolve })
    options?.signal?.addEventListener('abort', () => reject(new Error('killed')))
  }))
  return { claude, runs }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 30))

// TC-022 (D-26, D-32): a cancelled running job holds its slot until its run closes, and its answer is dropped.
test('a cancelled running job holds its slot until close, and its late answer is not written', async () => {
  const store = await storeWith(ids[0]!, ids[1]!)
  const { claude, runs } = gatedClaude()
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ids[0]!)
  await startClassifying(store, queue, ids[1]!)
  await vi.waitFor(() => expect(runs).toHaveLength(1))

  queue.cancel(ids[0]!)
  await pause()
  expect(runs).toHaveLength(1)

  runs[0]!.answer(recipe)
  await vi.waitFor(() => expect(runs).toHaveLength(2))
  expect(await readDraftById(store, ids[0]!)).toMatchObject({ classification: 'classifying' })
  expect((await readDraftById(store, ids[0]!))?.title).not.toBe('Late')
})

// TC-022: a cancelled waiting job leaves the queue at once and never runs.
test('a cancelled waiting job never runs, and frees its place in the queue', async () => {
  const store = await storeWith(ids[0]!, ids[1]!, ids[2]!)
  const { claude, runs } = gatedClaude()
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 1 })
  await startClassifying(store, queue, ids[0]!)
  await vi.waitFor(() => expect(runs).toHaveLength(1))
  await startClassifying(store, queue, ids[1]!)
  expect(queue.isFull()).toBe(true)

  queue.cancel(ids[1]!)
  expect(queue.isFull()).toBe(false)
  runs[0]!.answer(recipe)
  await vi.waitFor(async () => expect(await readClassifications(store, [ids[0]!])).toEqual({ [ids[0]!]: 'recipe' }))
  await pause()
  expect(runs).toHaveLength(1)
})

// TC-022: Delete all cancels every job, the running one included.
test('cancelAll empties the queue and drops the running answer', async () => {
  const store = await storeWith(ids[0]!, ids[1]!)
  const { claude, runs } = gatedClaude()
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ids[0]!)
  await startClassifying(store, queue, ids[1]!)
  await vi.waitFor(() => expect(runs).toHaveLength(1))

  queue.cancelAll()
  runs[0]!.answer(recipe)
  await pause()
  expect(runs).toHaveLength(1)
  expect(await readClassifications(store, [ids[0]!])).toEqual({ [ids[0]!]: 'classifying' })
})

// TC-022 (D-32): stopping the server kills the running child.
test('stop kills the running child and runs nothing more', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const store = await storeWith(ids[0]!, ids[1]!)
  const { claude, runs } = gatedClaude()
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ids[0]!)
  await startClassifying(store, queue, ids[1]!)
  await vi.waitFor(() => expect(runs).toHaveLength(1))

  queue.stop()
  expect(runs[0]!.signal?.aborted).toBe(true)
  await pause()
  expect(runs).toHaveLength(1)
})

// TC-023 (D-10): at start, a draft left waiting or classifying by the last run is not classified.
test('failInterruptedClassification turns waiting and classifying drafts not classified, and leaves the rest', async () => {
  const store = await storeWith(ids[0]!, ids[1]!, ids[2]!)
  await store.transaction(async (tx) => {
    await tx.run("UPDATE draft SET classification = 'waiting' WHERE id = $1", [ids[0]!])
    await tx.run("UPDATE draft SET classification = 'classifying' WHERE id = $1", [ids[1]!])
    await tx.run("UPDATE draft SET classification = 'recipe' WHERE id = $1", [ids[2]!])
  })
  expect(await failInterruptedClassification(store)).toBe(2)
  expect(await readClassifications(store, ids)).toEqual({ [ids[0]!]: 'not-classified', [ids[1]!]: 'not-classified', [ids[2]!]: 'recipe' })
})

// TC-024 (D-12, R-101): Keep, Discard and Delete all cancel the draft's job before they write.
test('Keep while waiting cancels the job and keeps a note with no classification', async () => {
  const store = await storeWith(ids[0]!)
  await store.transaction((tx) => tx.run("UPDATE draft SET classification = 'waiting' WHERE id = $1", [ids[0]!]))
  const cancel = vi.spyOn(classifyQueue, 'cancel')
  const kept = (await findRoute('POST', `/api/store/drafts/${ids[0]}/keep`)!.handle(store, [ids[0]!], { fields: { title: 'T', text: 'x', tags: [], urls: [] } }, new URLSearchParams())) as { noteId: string }
  expect(cancel).toHaveBeenCalledWith(ids[0])
  expect((await readNoteById(store, kept.noteId))?.classification).toBeUndefined()
})

test('Discard cancels the job, and Delete all cancels every job', async () => {
  const store = await storeWith(ids[0]!)
  const cancel = vi.spyOn(classifyQueue, 'cancel')
  const cancelAll = vi.spyOn(classifyQueue, 'cancelAll')
  await findRoute('DELETE', `/api/store/drafts/${ids[0]}`)!.handle(store, [ids[0]!], {}, new URLSearchParams())
  expect(cancel).toHaveBeenCalledWith(ids[0])
  await findRoute('POST', '/api/store/delete-all')!.handle(store, [], {}, new URLSearchParams())
  expect(cancelAll).toHaveBeenCalled()
})
