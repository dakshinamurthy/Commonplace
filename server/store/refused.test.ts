// TC-SEC-10 (R-010, D-36, F-13): which requests the store refuses before reading them. Portless:
// `refused` reads only the request's method and headers.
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

describe.each(writes)('%s %s', (method) => {
  test('the app page’s own write is answered', () => {
    expect(refused(request(method, SAME_SITE))).toBeUndefined()
  })

  test('a write from another site is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': 'cross-site' }))).toBe('Same site only.')
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': 'same-site' }))).toBe('Same site only.')
  })

  test('a write with no Sec-Fetch-Site is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, 'sec-fetch-site': undefined }))).toBe('Same site only.')
  })

  test('a write whose Origin names another server is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, origin: 'http://evil.test' }))).toBe('Same site only.')
    expect(refused(request(method, { ...SAME_SITE, origin: 'http://localhost:5173' }))).toBeUndefined()
  })

  test('a foreign Host is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, host: 'evil.test' }))).toBe('Unknown host.')
  })

  test('a write that is not JSON is refused', () => {
    expect(refused(request(method, { ...SAME_SITE, 'content-type': 'text/plain' }))).toBe('Send JSON.')
  })
})

test('a read needs only a local Host', () => {
  expect(refused(request('GET', { host: 'localhost:5180' }))).toBeUndefined()
  expect(refused(request('GET', { host: 'evil.test' }))).toBe('Unknown host.')
})

// The Vite dev and preview proxy forwards the page's own Host (changeOrigin off in vite.config.ts).
test('a write proxied from the page keeps its Host and is answered; a rewritten Host is not', () => {
  const page = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: 'http://localhost:5173' }
  expect(refused(request('POST', { ...page, host: 'localhost:5173' }))).toBeUndefined()
  expect(refused(request('POST', { ...page, host: '127.0.0.1:5181' }))).toBe('Same site only.')
})
