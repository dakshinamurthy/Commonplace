import { request as httpRequest } from 'node:http'
import { expect, test } from '@playwright/test'

// Sends a raw request, so the Host header is exactly what a DNS-rebound page would send.
function statusOf(baseURL: string, path: string, headers: Record<string, string>, method = 'GET'): Promise<number> {
  const url = new URL(path, baseURL)
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: url.hostname, port: url.port, path: url.pathname, method, headers }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end(method === 'POST' ? '{}' : undefined)
  })
}

// E2E-011 (UF-014, TC-SEC-03, TC-SEC-04, security F-7): requests from another site or under another
// Host never reach the recipe helper, in dev and in preview.
test('refuses recipe requests from another site or under a foreign Host', async ({ baseURL }) => {
  const host = new URL(baseURL!).host
  const crossSite = { host, 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }
  expect(await statusOf(baseURL!, '/api/recipes/runs', crossSite, 'POST')).toBe(403)
  expect(await statusOf(baseURL!, '/api/recipes/saved', crossSite, 'DELETE')).toBe(403)

  expect(await statusOf(baseURL!, '/api/recipes/saved', { host: 'evil.test', 'sec-fetch-site': 'same-origin' })).toBe(403)

  // The app's own page still gets through.
  expect(await statusOf(baseURL!, '/api/recipes/saved', { host, 'sec-fetch-site': 'same-origin' })).toBe(200)
})
