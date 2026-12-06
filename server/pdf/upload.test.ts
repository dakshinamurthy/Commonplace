// POST /api/store/pdfs through the real HTTP server: a PDF's bytes become a converting note that
// fills in; anything else is refused. Docling is the stand-in (e2e/fixtures/fake-docling.mjs).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deleteAll } from '../store/adminStore.ts'
import { Store } from '../store/database.ts'
import { storeServer } from '../store/server.ts'
import type { Converted, Docling } from './docling.ts'
import { readPdfDocument } from './pdfStore.ts'

const SURVEY = readFileSync('e2e/fixtures/survey.pdf')
const FAILING = Buffer.concat([SURVEY, Buffer.from('\n%FAKE_DOCLING_FAIL\n')])
let store: Store
let port: number
let stop: () => Promise<void>
let temp: string

beforeEach(async () => {
  temp = mkdtempSync(join(tmpdir(), 'upload-test-'))
  // os.tmpdir() reads TMPDIR on each call, so the store's temporary folders land here.
  vi.stubEnv('TMPDIR', temp)
  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  await serve()
})

async function serve(docling?: Docling): Promise<void> {
  store = await Store.open(':memory:')
  const server = storeServer(store, docling)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
  stop = async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
}

afterEach(async () => {
  await stop()
  vi.unstubAllEnvs()
  rmSync(temp, { recursive: true, force: true })
})

const countOf = async (table: string) => Number((await store.transaction((tx) => tx.first(`SELECT count(*) AS n FROM ${table}`)))?.n)
const tempFolders = () => readdirSync(temp).filter((name) => name.startsWith('commonplace-pdf-'))
const statusOf = async (id: string) => (await readPdfDocument(store, id))?.status
const settled = (id: string, status: string) => vi.waitFor(async () => expect(await statusOf(id)).toBe(status), { timeout: 10_000, interval: 100 })

function post(body: Buffer | Readable, contentType = 'application/pdf', fileName: string | null = 'survey.pdf', folderPath?: string): Promise<{ status: number; body: { noteId?: string; error?: string } }> {
  const headers: Record<string, string> = { host: `localhost:${port}`, 'content-type': contentType }
  if (fileName !== null) headers['x-file-name'] = fileName
  if (folderPath) headers['x-folder-path'] = folderPath
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/store/pdfs', headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    sent.on('error', reject)
    if (body instanceof Readable) body.pipe(sent)
    else sent.end(body)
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

// TC-020 (R-007), TC-SEC-005: a failure ends `failed`, leaves no file, and the queue moves on.
test('a PDF Docling cannot convert ends failed, its temp folder is gone, and the next one still converts', async () => {
  const broken = (await post(FAILING)).body.noteId!
  const next = (await post(SURVEY)).body.noteId!
  await settled(broken, 'failed')
  await settled(next, 'done')
  expect(tempFolders()).toEqual([])
})

// TC-021 (R-011): one conversion at a time.
test('a second upload waits for the first to finish converting', async () => {
  const runs: { start: number; end: number }[] = []
  await stop()
  await serve(async () => {
    const run = { start: Date.now(), end: 0 }
    await new Promise((resolve) => setTimeout(resolve, 200))
    run.end = Date.now()
    runs.push(run)
    return { kind: 'notext' }
  })
  const ids = [(await post(SURVEY)).body.noteId!, (await post(SURVEY)).body.noteId!]
  for (const id of ids) await settled(id, 'notext')
  expect(runs[1]!.start).toBeGreaterThanOrEqual(runs[0]!.end)
})

// TC-022 (R-012).
test('Delete all leaves no PDF document behind', async () => {
  await settled((await post(SURVEY)).body.noteId!, 'done')
  await deleteAll(store)
  expect(await countOf('pdf_document')).toBe(0)
})

// TC-033 (D-21, F-9): 50 waiting or converting, then the store says so and records nothing.
test('with 50 PDFs waiting, the next is refused with the queue message and nothing is recorded', async () => {
  let release: (converted: Converted) => void = () => {}
  const held = new Promise<Converted>((resolve) => (release = resolve))
  await stop()
  await serve(() => held)
  for (let n = 0; n < 50; n += 1) expect((await post(SURVEY)).status).toBe(200)
  const notes = await countOf('note')
  const refused = await post(SURVEY, 'application/pdf', 'one-more.pdf')
  expect(refused).toEqual({ status: 503, body: { error: 'Too many PDFs are waiting to convert. Try again when some have finished.' } })
  expect(await countOf('note')).toEqual(notes)
  expect(await countOf('folder_file')).toBe(0)
  release({ kind: 'notext' })
  await vi.waitFor(async () => expect((await post(SURVEY)).status).toBe(200), { timeout: 10_000 })
})

// TC-SEC-004: hostile bytes end 400 or failed, and leave no file.
test.each([
  ['an empty file', Buffer.alloc(0)],
  ['HTML named .pdf', Buffer.from('<html><body>hi</body></html>')],
])('%s is refused with no note and no temp folder', async (_name, body) => {
  expect(await post(body)).toEqual({ status: 400, body: { error: 'This file is not a PDF.' } })
  expect(await countOf('note')).toBe(0)
  expect(tempFolders()).toEqual([])
})

test('%PDF- followed by junk ends failed with no temp folder', async () => {
  await settled((await post(Buffer.from('%PDF-1.7\n\u0000\u00ffjunk'))).body.noteId!, 'failed')
  expect(tempFolders()).toEqual([])
})

// TC-SEC-005: an upload cut off half-way leaves no file and no note.
test('an upload aborted mid-way leaves no temp folder', async () => {
  const sent = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/store/pdfs', headers: { host: `localhost:${port}`, 'content-type': 'application/pdf', 'x-file-name': 'cut.pdf', 'content-length': '1000000' } })
  sent.on('error', () => {})
  sent.write(SURVEY.subarray(0, 1000))
  await vi.waitFor(() => expect(tempFolders()).toHaveLength(1))
  sent.destroy()
  await vi.waitFor(() => expect(tempFolders()).toEqual([]))
  expect(await countOf('note')).toBe(0)
})

// TC-SEC-012: the name is a value, never SQL.
test('a file name that looks like SQL is stored literally', async () => {
  const id = (await post(SURVEY, 'application/pdf', encodeURIComponent("'; DROP TABLE note;--.pdf"))).body.noteId!
  expect(await store.transaction((tx) => tx.first('SELECT title FROM note WHERE id = $1', [id]))).toEqual({ title: "'; DROP TABLE note;--" })
})

// TC-SEC-013 (F-9): the bytes stream to disk; the store never holds the whole file.
test('a 50 MB upload does not grow memory by its size', async () => {
  await stop()
  await serve(async () => ({ kind: 'notext' }))
  const megabyte = Buffer.alloc(1024 * 1024, 0x20)
  megabyte.write('%PDF-1.7\n')
  const chunks = function* () {
    for (let n = 0; n < 50; n += 1) yield n === 0 ? megabyte : megabyte.subarray(0, 1024 * 1024)
  }
  const before = process.memoryUsage()
  const answer = await post(Readable.from(chunks()))
  const after = process.memoryUsage()
  expect(answer.status).toBe(200)
  // Buffering the file would grow memory by at least its 50 MB. 20 MB leaves room for the process's
  // own churn, which CI's Linux runner measured at 12 MB once image classification was merged in.
  expect(after.heapUsed + after.arrayBuffers - (before.heapUsed + before.arrayBuffers)).toBeLessThan(20 * 1024 * 1024)
  await settled(answer.body.noteId!, 'notext')
})

// TC-034 (D-21, F-12): before `npm run pdf:setup` there is no Python, so the store says how to set
// up and records nothing; the folder path stays unrecorded, so a later Sync still sends the PDF.
test('with no Python set up, a PDF is refused with how to set up, and nothing is recorded until it is', async () => {
  vi.stubEnv('COMMONPLACE_PYTHON', join(temp, 'no-python-here'))
  const refused = await post(SURVEY, 'application/pdf', 'survey.pdf', '/Users/me/Papers/survey.pdf')
  expect(refused).toEqual({ status: 503, body: { error: 'PDF conversion is not set up. Run npm run pdf:setup.' } })
  expect(await countOf('note')).toBe(0)
  expect(await countOf('folder_file')).toBe(0)
  expect(tempFolders()).toEqual([])

  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  const accepted = await post(SURVEY, 'application/pdf', 'survey.pdf', '/Users/me/Papers/survey.pdf')
  expect(accepted.status).toBe(200)
  expect(await countOf('folder_file')).toBe(1)
  await settled(accepted.body.noteId!, 'done')
})
