// Folder watch (D-5, R-002): Sync re-reads the drafts once a draft is in the store's queue, so a
// second image shows "Waiting to classify…" while the first is still classifying. Before this, the
// list was re-read only when OCR ended, before /classify, and the poll never saw the draft waiting.
import { afterEach, expect, test, vi } from 'vitest'

const store = vi.hoisted(() => ({ classifyDraft: vi.fn(), readClassifications: vi.fn() }))
vi.mock('../notes', () => store)

import { classifyAndWait } from './classifyScreenshot'

afterEach(() => vi.resetAllMocks())

test('says the draft is queued as soon as the store accepts it, before Claude answers', async () => {
  store.classifyDraft.mockResolvedValue({ classification: 'waiting' })
  let answer: (value: Record<string, string>) => void = () => undefined
  store.readClassifications.mockReturnValue(new Promise((resolve) => (answer = resolve)))
  const queued = vi.fn()

  const outcome = classifyAndWait('d1', 1, queued)
  await vi.waitFor(() => expect(queued).toHaveBeenCalledTimes(1))
  expect(store.readClassifications).toHaveBeenCalled()

  answer({ d1: 'content' })
  expect(await outcome).toEqual({ status: 'draft' })
  expect(queued).toHaveBeenCalledTimes(1)
})

test('says queued even when the store refuses, so nothing waits on it forever', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  store.classifyDraft.mockRejectedValue(new Error('store down'))
  const queued = vi.fn()
  expect(await classifyAndWait('d1', 1, queued)).toEqual({ status: 'draft' })
  expect(queued).toHaveBeenCalledTimes(1)
})

// TC-SEC-09 (D-35): a full queue is asked again after a wait, so the draft settles once there is room.
test('re-offers a draft the store found full until the queue takes it', async () => {
  store.classifyDraft
    .mockResolvedValueOnce({ classification: null, full: true })
    .mockResolvedValueOnce({ classification: null, full: true })
    .mockResolvedValueOnce({ classification: 'waiting' })
  store.readClassifications.mockResolvedValue({ d1: 'recipe' })
  expect(await classifyAndWait('d1', 1)).toEqual({ status: 'draft' })
  expect(store.classifyDraft).toHaveBeenCalledTimes(3)
})

// TC-SEC-AI-08 (D-35): a paused queue answers not classified at once; nothing is polled.
test('a paused queue settles the draft as not classified without polling', async () => {
  store.classifyDraft.mockResolvedValue({ classification: 'not-classified' })
  expect(await classifyAndWait('d1', 1)).toEqual({ status: 'draft' })
  expect(store.readClassifications).not.toHaveBeenCalled()
})
