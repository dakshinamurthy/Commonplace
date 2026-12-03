import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPageMeta } from './fetchPageMeta'

const LINK = 'https://github.com/alesha-pro/tools'
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

afterEach(() => vi.restoreAllMocks())

// TC-009 (R-005): every way the endpoint can fail is one answer, and no address is ever logged (M-14).
describe('TC-009 fetchPageMeta', () => {
  it('asks the app’s own endpoint and returns the title and summary', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { title: 'Tools', summary: 'Scripts' }))

    expect(await fetchPageMeta(LINK)).toEqual({ ok: true, title: 'Tools', summary: 'Scripts' })
    expect(fetchSpy).toHaveBeenCalledWith(`/api/page-meta?url=${encodeURIComponent(LINK)}`)
  })

  it.each([
    ['no endpoint (404)', () => Promise.resolve(new Response('not found', { status: 404 }))],
    ['https-only (400)', () => Promise.resolve(json(400, { error: 'https-only' }))],
    ['unreadable (502)', () => Promise.resolve(json(502, { error: 'unreadable' }))],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['JSON of the wrong shape', () => Promise.resolve(json(200, { title: 7 }))],
  ])('is { ok: false } for %s, logging only a static message', async (_name, answer) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(answer)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    expect(await fetchPageMeta(LINK)).toEqual({ ok: false })
    expect(JSON.stringify(log.mock.calls)).not.toContain('github')
  })
})
