import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { sameOrigin } from './recipesPlugin'

const request = (headers: Record<string, string>) => ({ headers: { host: 'localhost:5173', ...headers } }) as unknown as IncomingMessage

// TC-SEC-03 (security F-7): only the app's own page may call /api/recipes.
describe('TC-SEC-03 sameOrigin', () => {
  it('accepts a same-origin fetch, with or without an Origin naming this server', () => {
    expect(sameOrigin(request({ 'sec-fetch-site': 'same-origin' }))).toBe(true)
    expect(sameOrigin(request({ 'sec-fetch-site': 'same-origin', origin: 'http://localhost:5173' }))).toBe(true)
  })

  it('refuses another site, a missing Sec-Fetch-Site and an Origin naming another server', () => {
    expect(sameOrigin(request({ 'sec-fetch-site': 'cross-site' }))).toBe(false)
    expect(sameOrigin(request({ 'sec-fetch-site': 'same-site' }))).toBe(false)
    expect(sameOrigin(request({}))).toBe(false)
    expect(sameOrigin(request({ 'sec-fetch-site': 'same-origin', origin: 'http://evil.test' }))).toBe(false)
  })
})
