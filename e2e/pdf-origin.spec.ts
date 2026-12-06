import { readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { expect, test } from '@playwright/test'

type Answer = { status: number; allowOrigin: string | undefined }

// A raw request, so the test sets Origin and Sec-Fetch-Site exactly as another local page would.
// Each one gets its own connection: a 403 leaves the body unread.
function send(baseURL: string, method: string, path: string, headers: Record<string, string>, body?: Buffer): Promise<Answer> {
  const url = new URL(path, baseURL)
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: url.hostname, port: url.port, path: url.pathname, method, headers, agent: false }, (res) => {
      res.resume()
      resolve({ status: res.statusCode ?? 0, allowOrigin: res.headers['access-control-allow-origin'] })
    })
    req.on('error', reject)
    req.end(body)
  })
}

const FOREIGN = 'http://localhost:9999'
const NOTE = '0f8fad5b-d9cb-469f-a165-70867728950e'

// E2E-012 (TC-SEC-002, security F-6): neither Vite nor the store lets another local page in.
test('another local page cannot use the store through the app server', async ({ baseURL }) => {
  const host = new URL(baseURL!).host
  const preflight = await send(baseURL!, 'OPTIONS', '/api/store/pdfs', {
    host,
    origin: FOREIGN,
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'content-type,x-file-name',
  })
  expect(preflight.allowOrigin).toBeUndefined()
  expect(preflight.status >= 200 && preflight.status < 300).toBe(false)

  const pdf = { host, 'content-type': 'application/pdf', 'x-file-name': 'survey.pdf' }
  expect((await send(baseURL!, 'POST', '/api/store/pdfs', { ...pdf, origin: FOREIGN }, readFileSync('e2e/fixtures/survey.pdf'))).status).toBe(403)

  const json = { host, 'content-type': 'application/json' }
  const routes: [string, string, string | undefined][] = [
    ['POST', `/api/store/notes/${NOTE}/ask`, '{"question":"What?"}'],
    ['POST', '/api/store/delete-all', '{}'],
    ['GET', '/api/store/notes', undefined],
  ]
  const foreign: Record<string, string>[] = [{ origin: FOREIGN }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }]
  for (const sent of foreign) {
    for (const [method, path, body] of routes) {
      const answer = await send(baseURL!, method, path, { ...json, ...sent }, body === undefined ? undefined : Buffer.from(body))
      expect([method, path, sent, answer.status]).toEqual([method, path, sent, 403])
    }
  }

  // The app's own page still gets through.
  const own = { host, origin: `http://${host}`, 'sec-fetch-site': 'same-origin' }
  expect((await send(baseURL!, 'GET', '/api/store/notes', own)).status).toBe(200)
})
