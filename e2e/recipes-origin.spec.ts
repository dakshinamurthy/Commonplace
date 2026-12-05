import { request as httpRequest } from 'node:http'
import { expect, test } from '@playwright/test'

// Sends a raw request, so the Host header is exactly what a DNS-rebound page would send. Each one
// gets its own connection: a 403 leaves the body unread, which would garble a reused connection.
function statusOf(baseURL: string, path: string, headers: Record<string, string>, method = 'GET'): Promise<number> {
  const url = new URL(path, baseURL)
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: url.hostname, port: url.port, path: url.pathname, method, headers, agent: false }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end(method === 'GET' ? undefined : '{}')
  })
}

// E2E-011 (UF-014, TC-SEC-03, TC-SEC-04, security F-7): requests from another site or under another
// Host never reach the recipe helper, in dev and in preview.
test('refuses recipe requests from another site or under a foreign Host', async ({ baseURL }) => {
  const host = new URL(baseURL!).host
  const crossSite = { host, 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }
  // Every route that changes something (review R-14), each refused before it is read.
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e'
  const changing: [string, string][] = [
    ['POST', '/api/recipes/pipeline'],
    ['POST', '/api/recipes/saved'],
    ['DELETE', '/api/recipes/saved'],
    ['PUT', `/api/recipes/saved/${id}`],
    ['DELETE', `/api/recipes/saved/${id}`],
    ['PUT', `/api/recipes/saved/${id}/schedule`],
    ['DELETE', `/api/recipes/saved/${id}/schedule`],
    ['PUT', '/api/recipes/documents/Resume'],
    ['POST', '/api/recipes/runs'],
    ['POST', `/api/recipes/runs/${id}/answer`],
  ]
  for (const [method, path] of changing) expect([method, path, await statusOf(baseURL!, path, crossSite, method)]).toEqual([method, path, 403])

  expect(await statusOf(baseURL!, '/api/recipes/saved', { host: 'evil.test', 'sec-fetch-site': 'same-origin' })).toBe(403)

  // The app's own page still gets through.
  expect(await statusOf(baseURL!, '/api/recipes/saved', { host, 'sec-fetch-site': 'same-origin' })).toBe(200)
})
