// The classification queue and what it writes into a draft (T-001: TC-003, TC-SEC-05 cwd,
// TC-SEC-13). Claude here is a stand-in, never a real run.
import { existsSync, readdirSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type { Claude } from './claude.ts'
import { readClassifications, startClassifying } from './classify.ts'
import { ClassifyQueue } from './classifyQueue.ts'
import { Store } from './database.ts'
import { readDraftById, saveDraft } from './draftsStore.ts'

const NOW = '2026-12-05T10:00:00.000Z'
const content = (title: string) => JSON.stringify({ structured_output: { type: 'content', prompts: [], title, tags: ['news'] } })
const stores: Store[] = []

afterEach(() => stores.splice(0).forEach((store) => store.close()))

async function storeWith(...drafts: Array<[id: string, text: string]>): Promise<Store> {
  const store = await Store.open(':memory:')
  stores.push(store)
  for (const [id, ocrText] of drafts) await saveDraft(store, { id, source: 'screenshot', attachmentId: `img-${id}`, ocrText, urls: [], ocrStatus: 'done', capturedAt: NOW }, { id: `img-${id}`, mime: 'image/png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) })
  return store
}

const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444']

test('a queued draft waits, then is classified as content with its title and tags', async () => {
  const store = await storeWith([ids[0]!, 'Release notes'])
  let finish: (printed: string) => void = () => undefined
  const queue = new ClassifyQueue(vi.fn<Claude>(() => new Promise((resolve) => (finish = resolve))), { timeoutMs: 30_000, maxPending: 20 })
  expect(await startClassifying(store, queue, ids[0]!)).toMatchObject({ status: 202, body: { classification: 'waiting' } })
  await vi.waitFor(async () => expect(await readClassifications(store, [ids[0]!])).toEqual({ [ids[0]!]: 'classifying' }))
  finish(content('About release notes'))
  await vi.waitFor(async () => expect(await readDraftById(store, ids[0]!)).toMatchObject({ classification: 'content', title: 'About release notes', tags: ['news'] }))
})

// TC-003 (R-008): one run at a time, first in first out.
test('four drafts are classified one at a time, in the order they were queued', async () => {
  const store = await storeWith(...ids.map((id, i): [string, string] => [id, `text ${i}`]))
  const started: string[] = []
  const finishers: Array<() => void> = []
  const claude = vi.fn<Claude>((_, input) => {
    started.push(input.match(/text \d/)![0])
    return new Promise((resolve) => finishers.push(() => resolve(content('T'))))
  })
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  for (const id of ids) await startClassifying(store, queue, id)
  for (let done = 0; done < ids.length; done++) {
    await vi.waitFor(() => expect(started).toHaveLength(done + 1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(started).toHaveLength(done + 1)
    finishers[done]!()
  }
  expect(started).toEqual(['text 0', 'text 1', 'text 2', 'text 3'])
  await vi.waitFor(async () => expect(Object.values(await readClassifications(store, ids))).toEqual(['content', 'content', 'content', 'content']))
})

// TC-SEC-05 (D-32): each run starts in a new, empty folder that is removed after.
test('each run gets a fresh empty folder with a 30 s limit, removed after', async () => {
  const store = await storeWith([ids[0]!, 'a'], [ids[1]!, 'b'])
  const folders: string[] = []
  const claude = vi.fn<Claude>(async (_args, _input, options) => {
    folders.push(options!.cwd!)
    expect(readdirSync(options!.cwd!)).toEqual([])
    expect(options!.timeoutMs).toBe(30_000)
    return content('T')
  })
  const queue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ids[0]!)
  await startClassifying(store, queue, ids[1]!)
  await vi.waitFor(async () => expect(Object.values(await readClassifications(store, ids.slice(0, 2)))).toEqual(['content', 'content']))
  expect(new Set(folders).size).toBe(2)
  folders.forEach((folder) => expect(existsSync(folder)).toBe(false))
})

// TC-SEC-13 (R-010): only the stored text is sent, never the image or where it lives.
test('argv and stdin hold the text and no image bytes, data URL or attachment', async () => {
  const store = await storeWith([ids[0]!, 'Release notes'])
  const claude = vi.fn<Claude>(async () => content('T'))
  await startClassifying(store, new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 }), ids[0]!)
  await vi.waitFor(() => expect(claude).toHaveBeenCalled())
  const [args, input] = claude.mock.calls[0]!
  const sent = [...args, input].join('\n')
  expect(input).toContain('Release notes')
  for (const leak of ['\u0089PNG', 'iVBOR', 'data:image', `img-${ids[0]}`, '/api/store/attachments', '.png']) expect(sent).not.toContain(leak)
})

test('a failed run leaves the draft not classified and logs only a reason and the draft id', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const store = await storeWith([ids[0]!, 'SECRET-MARKER text'])
  const queue = new ClassifyQueue(vi.fn<Claude>(async () => Promise.reject(new Error('claude exited with 1: SECRET-MARKER'))), { timeoutMs: 30_000, maxPending: 20 })
  await startClassifying(store, queue, ids[0]!)
  await vi.waitFor(async () => expect(await readClassifications(store, [ids[0]!])).toEqual({ [ids[0]!]: 'not-classified' }))
  expect(JSON.stringify(errors.mock.calls)).not.toContain('SECRET-MARKER')
  expect(JSON.stringify(errors.mock.calls)).toContain(ids[0])
  errors.mockRestore()
})

test('readClassifications reads only the column, and a gone draft is missing', async () => {
  const store = await storeWith([ids[0]!, 'secret text'])
  expect(await readClassifications(store, [ids[0]!, ids[1]!])).toEqual({ [ids[0]!]: null, [ids[1]!]: 'missing' })
})
