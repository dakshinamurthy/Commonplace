// TC-SEC-10 (R-010, D-36, F-13): which requests the store refuses before reading them. Portless:
// `refused` reads only the request's method, path and headers. Merged with main's rule (pdf-ingest
// F-6, OQ-P6; the user chose it at the 2026-12-06 merge): a page from another site is refused, and a
// client that sends no browser headers (curl, a local script) is answered.
import type { IncomingMessage } from 'node:http'
import { describe, expect, test } from 'vitest'
import { refused } from './server.ts'

const SAME_SITE = { host: 'localhost:5173', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }

function request(method: string, headers: Record<string, string | undefined>): IncomingMessage {
  return { method, headers } as unknown as IncomingMessage
}

const writes = [
  ['POST', '/api/store/drafts/5b1f4c2e-8a0d-4c55-9a51-0e6f3f1d2a10/classify'],
  ['POST', '/api/store/delete-all'],
  ['PATCH', '/api/store/drafts/x'],
  ['DELETE', '/api/store/notes/x'],
] as const

describe.each(writes)('%s %s', (method, path) => {
  test('the app page’s own write is answered', () => {
    expect(refused(request(method, SAME_SITE), path)).toBeUndefined()
  })

  test('a write from another site is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': 'cross-site' }), path)).toBe('Not from this app.')
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': 'same-site' }), path)).toBe('Not from this app.')
  })

  test('a client that sends no browser headers is answered (OQ-P6)', () => {
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': undefined }), path)).toBeUndefined()
  })

  test('a write whose Origin names another server is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, origin: 'http://evil.test' }), path)).toBe('Not from this app.')
    expect(refused(request(method, { ...SAME_SITE, origin: 'http://localhost:5173' }), path)).toBeUndefined()
  })

  test('a foreign Host is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, host: 'evil.test' }), path)).toBe('Unknown host.')
  })

  // A DELETE carries no body; another site's DELETE needs a CORS preflight the store never approves.
  test.skipIf(method === 'DELETE')('a write that is not JSON is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, 'content-type': 'text/plain' }), path)).toBe('Send JSON.')
  })
})

test('a read needs only a local Host', () => {
  expect(refused(request('GET', { host: 'localhost:5180' }), '/api/store/notes')).toBeUndefined()
  expect(refused(request('GET', { host: 'evil.test' }), '/api/store/notes')).toBe('Unknown host.')
})

// The Vite dev and preview proxy forwards the page's own Host (changeOrigin off in vite.config.ts).
test('a write proxied from the page keeps its Host and is answered; a rewritten Host is not', () => {
  const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: 'http://localhost:5173' }
  expect(refused(request('POST', { ...page, host: 'localhost:5173' }), '/api/store/drafts')).toBeUndefined()
  expect(refused(request('POST', { ...page, host: '127.0.0.1:5181' }), '/api/store/drafts')).toBe('Not from this app.')
})
