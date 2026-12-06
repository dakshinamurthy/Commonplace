// The store server's own checks: who it answers, what it refuses and with which status, and the
// one-time browser import, against a real in-memory DuckDB behind the real HTTP server.
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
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
  const headers = { host: `localhost:${port}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'content-length': String(size) }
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

// TC-SEC-10 (R-010, D-36, F-13): another site can neither queue a paid run nor delete data.
describe('writes from another site', () => {
  const classify = `/drafts/5b1f4c2e-8a0d-4c55-9a51-0e6f3f1d2a10/classify`

  test.each([classify, '/delete-all'])('POST %s is a 403 cross-site, with a foreign Host or text/plain', async (path) => {
    expect(await call('POST', path, { ...json({}), headers: { 'sec-fetch-site': 'cross-site' } })).toEqual({ status: 403, body: { error: 'Not from this app.' } })
    expect(await call('POST', path, { ...json({}), host: 'evil.test' })).toEqual({ status: 403, body: { error: 'Unknown host.' } })
    expect(await call('POST', path, { body: '{}', contentType: 'text/plain' })).toEqual({ status: 403, body: { error: 'Send JSON.' } })
  })

  test('a refused Delete all leaves the data there', async () => {
    await call('POST', '/import', json(browserData([note('a', ['x'])])))
    expect((await call('POST', '/delete-all', { ...json({}), headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403)
    expect((await call('GET', '/counts')).body).toEqual({ drafts: 0, attachments: 0, notes: 1 })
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

const DRAFT_ID = '5b1f4c2e-8a0d-4c55-9a51-0e6f3f1d2a10'

async function screenshotDraft(ocrText: string) {
  const draft = { id: DRAFT_ID, source: 'screenshot', ocrText, urls: [], ocrStatus: 'done', capturedAt: new Date().toISOString() }
  expect((await call('POST', '/drafts', json({ draft }))).status).toBe(200)
}

// TC-002 (R-001, R-008): classify queues and answers 202; polling reads the column, never the text.
// The store runs the stand-in claude (COMMONPLACE_CLAUDE), which answers content.
describe('classifying a screenshot draft', () => {
  test('POST classify queues it; GET classification reads only the column until it settles', async () => {
    await screenshotDraft('Release notes\nVersion 2 is out')
    expect(await call('POST', `/drafts/${DRAFT_ID}/classify`, json({}))).toEqual({ status: 202, body: { classification: 'waiting' } })
    await vi.waitFor(async () => expect((await call('GET', `/drafts/classification?ids=${DRAFT_ID}`)).body).toEqual({ [DRAFT_ID]: 'content' }), { timeout: 10_000 })
    const [draft] = (await call('GET', '/drafts')).body as Array<Record<string, unknown>>
    expect(draft).toMatchObject({ classification: 'content', title: 'About Release notes', tags: ['screenshot', 'suggested'] })
  })

  test('a draft never classified reads null, and the answer never carries its text', async () => {
    await screenshotDraft('private words')
    const answer = await call('GET', `/drafts/classification?ids=${DRAFT_ID}`)
    expect(answer).toEqual({ status: 200, body: { [DRAFT_ID]: null } })
    expect(JSON.stringify(answer.body)).not.toContain('private')
  })

  // TC-SEC-11 (F-13, D-36).
  test('a non-UUID id is a 400 on classify and in ids=', async () => {
    expect((await call('POST', '/drafts/d1/classify', json({}))).status).toBe(400)
    expect((await call('GET', `/drafts/classification?ids=${DRAFT_ID},nope`)).status).toBe(400)
  })

  test('a classify body over 64 KB is a 413, and any body field is a 400', async () => {
    await screenshotDraft('text')
    expect((await call('POST', `/drafts/${DRAFT_ID}/classify`, json({ text: 'x'.repeat(65 * 1024) }))).status).toBe(413)
    expect((await call('POST', `/drafts/${DRAFT_ID}/classify`, json({ text: 'forged' }))).status).toBe(400)
  })
})
