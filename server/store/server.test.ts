// The store server's own checks: who it answers, what it refuses and with which status, and the
// one-time browser import, against a real in-memory DuckDB behind the real HTTP server.
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { Store } from './database.ts'
import { storeServer } from './server.ts'

type Answer = { status: number; body: unknown }
type Options = { body?: string; host?: string; contentType?: string; headers?: Record<string, string> }

let store: Store
let port: number
let stop: () => Promise<void>

beforeEach(async () => {
  store = await Store.open(':memory:')
  const server = storeServer(store)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
  stop = async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
})

afterEach(() => stop())

// node:http rather than fetch, because fetch will not let a test set the Host header.
function call(method: string, path: string, options: Options = {}): Promise<Answer> {
  const headers: Record<string, string> = { host: options.host ?? `localhost:${port}`, ...options.headers }
  if (options.body !== undefined) headers['content-type'] = options.contentType ?? 'application/json'
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ host: '127.0.0.1', port, method, path: `/api/store${path}`, headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') }))
    })
    sent.on('error', reject)
    sent.end(options.body)
  })
}

// Sends only the headers of an upload that says it is too large, and reads the store's answer.
function declareLargeBody(size: number): Promise<number> {
  const headers = { host: `localhost:${port}`, 'content-type': 'application/json', 'content-length': String(size) }
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/store/import', headers }, (response) => {
      resolve(response.statusCode ?? 0)
      sent.destroy()
    })
    sent.on('error', reject)
    sent.flushHeaders()
  })
}

const json = (value: unknown) => ({ body: JSON.stringify(value) })

function note(id: string, tags: string[]) {
  const now = new Date().toISOString()
  return { id, title: `Note ${id}`, text: '', tags, urls: [], source: 'link', capturedAt: now, updatedAt: now }
}

function browserData(notes: ReturnType<typeof note>[]) {
  return { notes, drafts: [], links: [], attachments: [] }
}

describe('who the store answers', () => {
  test('a Host naming another machine is refused, so DNS rebinding cannot reach it', async () => {
    expect(await call('GET', '/notes', { host: 'evil.example:80' })).toEqual({ status: 403, body: { error: 'Unknown host.' } })
  })

  test('localhost and 127.0.0.1 are answered', async () => {
    expect((await call('GET', '/notes')).status).toBe(200)
    expect((await call('GET', '/notes', { host: `127.0.0.1:${port}` })).status).toBe(200)
  })

  test('a write that is not JSON is refused, so a cross-site form cannot post to it', async () => {
    const answer = await call('POST', '/delete-all', { body: 'a=1', contentType: 'application/x-www-form-urlencoded' })
    expect(answer).toEqual({ status: 403, body: { error: 'Send JSON.' } })
  })
})

// TC-SEC-003: every PDF route is refused under a foreign Host, as /notes is above.
test.each([
  ['POST', '/pdfs'],
  ['GET', '/notes/pdf-text'],
  ['GET', '/notes/n1/pdf'],
  ['POST', '/notes/n1/ask'],
])('a foreign Host is refused on %s %s', async (method, path) => {
  const body = method === 'POST' ? '{}' : undefined
  expect(await call(method, path, { host: 'evil.example', body })).toEqual({ status: 403, body: { error: 'Unknown host.' } })
})

// F-6, OQ-P6: another local page (another dev server, a preview) is refused; the app's own page,
// and a client that sends neither header (curl, these tests), is answered.
describe('which pages the store answers', () => {
  const refusedAs = { status: 403, body: { error: 'Not from this app.' } }

  test.each([
    ['another port', { origin: 'http://localhost:9999' }],
    ['another host name for this machine', { origin: 'http://127.0.0.1:PORT' }],
    ['an opaque origin', { origin: 'null' }],
    ['a malformed origin', { origin: 'not a url' }],
    ['a cross-site fetch', { 'sec-fetch-site': 'cross-site' }],
    ['a same-site fetch', { 'sec-fetch-site': 'same-site' }],
  ])('%s is refused', async (_, sent) => {
    const headers = Object.fromEntries(Object.entries(sent).map(([key, value]) => [key, value.replace('PORT', String(port))]))
    expect(await call('GET', '/notes', { headers })).toEqual(refusedAs)
    expect(await call('POST', '/delete-all', { body: '{}', headers })).toEqual(refusedAs)
  })

  test('the app page, same-origin or with no fetch metadata, is answered', async () => {
    const own = { origin: `http://localhost:${port}`, 'sec-fetch-site': 'same-origin' }
    expect((await call('GET', '/notes', { headers: own })).status).toBe(200)
    expect((await call('GET', '/notes', { headers: { 'sec-fetch-site': 'none' } })).status).toBe(200)
    expect((await call('GET', '/notes')).status).toBe(200)
  })
})

describe('bad requests get their own status, not a 500', () => {
  test('a body that is not JSON is a 400', async () => {
    expect(await call('POST', '/delete-all', { body: '{not json' })).toEqual({ status: 400, body: { error: 'The body is not JSON.' } })
  })

  test('a body over the limit is a 413', async () => {
    expect(await declareLargeBody(26 * 1024 * 1024)).toBe(413)
  })

  test('a malformed escape in an id is a 400', async () => {
    expect(await call('GET', '/notes/%E0%A4%A')).toEqual({ status: 400, body: { error: 'The address is not valid.' } })
  })

  test('an unknown address is a 404', async () => {
    expect((await call('GET', '/nowhere')).status).toBe(404)
  })
})

describe('the one-time browser import', () => {
  test('imports once; a second import changes nothing', async () => {
    expect(await call('POST', '/import', json(browserData([note('a', ['x'])])))).toEqual({ status: 200, body: { imported: true } })
    expect(await call('POST', '/import', json(browserData([note('b', ['x'])])))).toEqual({ status: 200, body: { imported: false } })
    expect((await call('GET', '/counts')).body).toEqual({ drafts: 0, attachments: 0, notes: 1 })
  })

  test('Delete all keeps the import marker, so deleted notes are not imported again', async () => {
    await call('POST', '/import', json(browserData([note('a', ['x'])])))
    expect((await call('POST', '/delete-all', json({}))).body).toEqual({ ok: true })
    expect((await call('GET', '/counts')).body).toEqual({ drafts: 0, attachments: 0, notes: 0 })
    expect((await call('GET', '/import')).body).toEqual({ imported: true })
  })

  test('a failing record rolls the whole import back and answers 500, so the client can say so', async () => {
    const answer = await call('POST', '/import', json(browserData([note('a', ['x']), note('b', ['dup', 'dup'])])))
    expect(answer.status).toBe(500)
    expect((await call('GET', '/counts')).body).toEqual({ drafts: 0, attachments: 0, notes: 0 })
    expect((await call('GET', '/import')).body).toEqual({ imported: false })
  })
})
