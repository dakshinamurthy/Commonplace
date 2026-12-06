// TC-015 (R-007): Retry sends the Text as the reviewer left it, then asks the store to classify
// again. The network is the boundary stubbed here; server/store/classify.test.ts covers the store.
import { afterEach, expect, test, vi } from 'vitest'
import { retryClassifying } from './drafts'

afterEach(() => vi.unstubAllGlobals())

const ID = '11111111-1111-4111-8111-111111111111'

test('Retry PATCHes the current Text into the draft, then POSTs classify', async () => {
  const calls: Array<{ method: string; path: string; body: unknown }> = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push({ method: String(init.method), path, body: JSON.parse(String(init.body)) })
    return new Response(JSON.stringify(path.endsWith('/classify') ? { classification: 'waiting' } : { updated: true }), { status: path.endsWith('/classify') ? 202 : 200 })
  })
  expect(await retryClassifying(ID, 'FAKERECIPE\nOpen my saved jobs')).toEqual({ classification: 'waiting' })
  expect(calls).toEqual([
    { method: 'PATCH', path: `/api/store/drafts/${ID}`, body: { fields: { ocrText: 'FAKERECIPE\nOpen my saved jobs' } } },
    { method: 'POST', path: `/api/store/drafts/${ID}/classify`, body: {} },
  ])
})

test('Retry on a draft that is gone asks nothing more', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ updated: false })))
  vi.stubGlobal('fetch', fetch)
  expect(await retryClassifying(ID, 'text')).toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(1)
})
