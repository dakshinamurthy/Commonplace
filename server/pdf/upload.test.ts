// POST /api/store/pdfs through the real HTTP server: a PDF's bytes become a converting note that
// fills in; anything else is refused. Docling is the stand-in (e2e/fixtures/fake-docling.mjs).
import { readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Store } from '../store/database.ts'
import { storeServer } from '../store/server.ts'
import { readPdfDocument } from './pdfStore.ts'

let store: Store
let port: number
let stop: () => Promise<void>

beforeEach(async () => {
  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  store = await Store.open(':memory:')
  const server = storeServer(store)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
  stop = async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    store.close()
    vi.unstubAllEnvs()
  }
})

afterEach(() => stop())

function post(body: Buffer, contentType = 'application/pdf', fileName: string | null = 'survey.pdf'): Promise<{ status: number; body: { noteId?: string; error?: string } }> {
  const headers: Record<string, string> = { host: `localhost:${port}`, 'content-type': contentType }
  if (fileName !== null) headers['x-file-name'] = fileName
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/store/pdfs', headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

test('a PDF becomes a converting note that fills in', async () => {
  const answer = await post(readFileSync('e2e/fixtures/survey.pdf'))
  expect(answer.status).toBe(200)
  const id = answer.body.noteId!
  expect((await readPdfDocument(store, id))?.status).toBe('converting')
  await vi.waitFor(async () => expect((await readPdfDocument(store, id))?.status).toBe('done'), { timeout: 10_000, interval: 200 })
  expect((await readPdfDocument(store, id))?.parts).toHaveLength(6)
})

test('bytes that are not a PDF, or not sent as one, are refused', async () => {
  expect(await post(Buffer.from('hello'))).toEqual({ status: 400, body: { error: 'This file is not a PDF.' } })
})

// TC-SEC-001 (D-10): a write needs both the PDF type and a file name, two properties a cross-site
// page can send only after a preflight the store never approves. All 8 combinations.
test.each([
  ['text/plain', 'survey.pdf', 403],
  ['multipart/form-data', 'survey.pdf', 403],
  ['application/json', 'survey.pdf', 403],
  ['application/pdf', 'survey.pdf', 200],
  ['text/plain', null, 403],
  ['multipart/form-data', null, 403],
  ['application/json', null, 403],
  ['application/pdf', null, 403],
  ['application/pdf', '', 403],
])('%s with file name %j is answered %i', async (contentType, fileName, status) => {
  expect((await post(readFileSync('e2e/fixtures/survey.pdf'), contentType, fileName)).status).toBe(status)
})
