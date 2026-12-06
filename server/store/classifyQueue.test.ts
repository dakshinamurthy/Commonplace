// Back-pressure on the classification queue (T-009, D-35: TC-SEC-09, TC-SEC-AI-08). Claude here is
// a stand-in, never a real run.
import { afterEach, expect, test, vi } from 'vitest'
import { type Claude, ClaudeFailure } from './claude.ts'
import { readClassifications, startClassifying } from './classify.ts'
import { ClassifyQueue } from './classifyQueue.ts'
import { Store } from './database.ts'
import { saveDraft } from './draftsStore.ts'

const NOW = '2026-12-05T10:00:00.000Z'
const content = JSON.stringify({ structured_output: { type: 'content', prompts: [], title: 'T', tags: ['news'] } })
const stores: Store[] = []

afterEach(() => {
  stores.splice(0).forEach((store) => store.close())
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

async function storeWithDrafts(count: number): Promise<{ store: Store; ids: string[] }> {
  const store = await Store.open(':memory:')
  stores.push(store)
  const ids = Array.from({ length: count }, (_, i) => idOf(i + 1))
  for (const id of ids) await saveDraft(store, { id, source: 'screenshot', attachmentId: `img-${id}`, ocrText: `text ${id}`, urls: [], ocrStatus: 'done', capturedAt: NOW }, { id: `img-${id}`, mime: 'image/png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) })
  return { store, ids }
}

// TC-SEC-09: one draft runs and 20 wait; the rest are told it is full. `maxPending` counts only
// waiting drafts, as T-008's TC-022 test pins, so 23 drafts give the plan's two full answers.
test('past 20 waiting drafts the queue answers full and leaves the draft untouched', async () => {
  const { store, ids } = await storeWithDrafts(23)
  const finishers: Array<() => void> = []
  const queue = new ClassifyQueue(vi.fn<Claude>(() => new Promise((resolve) => finishers.push(() => resolve(content)))), { timeoutMs: 30_000, maxPending: 20 })
  const replies = []
  for (const id of ids) replies.push(await startClassifying(store, queue, id))
  expect(replies.slice(0, 21).every((reply) => reply.status === 202)).toBe(true)
  expect(replies.slice(21).map((reply) => [reply.status, reply.body])).toEqual([[200, { classification: null, full: true }], [200, { classification: null, full: true }]])
  expect(Object.values(await readClassifications(store, ids.slice(21)))).toEqual([null, null])

  await vi.waitFor(() => expect(finishers).toHaveLength(1))
  finishers[0]!()
  await vi.waitFor(async () => expect(await startClassifying(store, queue, ids[21]!)).toMatchObject({ status: 202 }))
})

// TC-SEC-AI-08: three failures in a row pause the queue 60 s; waiting drafts become not classified.
test('three failures in a row pause the queue for 60 s, then it runs again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'] })
  const { store, ids } = await storeWithDrafts(6)
  let healthy = false
  const claude = vi.fn<Claude>(async () => {
    if (healthy) return content
    throw new ClaudeFailure('timeout')
  })
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  for (const id of ids.slice(0, 5)) await startClassifying(store, queue, id)
  await vi.waitFor(async () => expect(Object.values(await readClassifications(store, ids.slice(0, 5)))).toEqual(Array(5).fill('not-classified')))
  expect(claude).toHaveBeenCalledTimes(3)

  expect(await startClassifying(store, queue, ids[5]!)).toMatchObject({ status: 200, body: { classification: 'not-classified' } })
  expect(claude).toHaveBeenCalledTimes(3)

  healthy = true
  vi.advanceTimersByTime(60_000)
  expect(await startClassifying(store, queue, ids[0]!)).toMatchObject({ status: 202 })
  await vi.waitFor(async () => expect(await readClassifications(store, [ids[0]!])).toEqual({ [ids[0]!]: 'content' }))
})

test('an answer between failures resets the count, so the queue is not paused', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { store, ids } = await storeWithDrafts(5)
  const results = [false, false, true, false, false]
  const claude = vi.fn<Claude>(async () => {
    if (results.shift()) return content
    throw new ClaudeFailure('exit', 1)
  })
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  for (const id of ids) await startClassifying(store, queue, id)
  await vi.waitFor(() => expect(claude).toHaveBeenCalledTimes(5))
  await vi.waitFor(async () => expect(Object.values(await readClassifications(store, ids))).toEqual(['not-classified', 'not-classified', 'content', 'not-classified', 'not-classified']))
})
