import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchLocal, UNREACHABLE, Unreachable } from './fetchLocal'

afterEach(() => vi.unstubAllGlobals())

describe('fetchLocal', () => {
  it('answers what the helper answered', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 422 }))
    expect((await fetchLocal('/api/x')).status).toBe(422)
  })

  it('says Commonplace could not be reached when nothing answers', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    const failure = await fetchLocal('/api/x').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(Unreachable)
    expect((failure as Error).message).toBe(UNREACHABLE)
  })

  it('passes an abort on unchanged', async () => {
    const abort = new DOMException('stopped', 'AbortError')
    vi.stubGlobal('fetch', () => Promise.reject(abort))
    await expect(fetchLocal('/api/x')).rejects.toBe(abort)
  })
})
