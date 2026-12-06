// What a failed, timed-out, aborted or interrupted conversion leaves behind: nothing (F-7, F-8).
// Temporary folders are made inside a test folder (TMPDIR), so the sweep never touches real ones.
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { doclingCli } from './docling.ts'
import { ownPrefix, sweepTempFolders } from './tempFolders.ts'

const SURVEY = readFileSync('e2e/fixtures/survey.pdf')
const SLEEP = Buffer.concat([SURVEY, Buffer.from('\n%FAKE_DOCLING_SLEEP\n')])
let temp: string

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'cleanup-test-'))
})
afterEach(() => rmSync(temp, { recursive: true, force: true }))

test("the start sweep removes this store's folders and only those", async () => {
  mkdirSync(join(temp, 'commonplace-pdf-5180-abc'))
  writeFileSync(join(temp, 'commonplace-pdf-5180-abc', 'document.pdf'), SURVEY)
  mkdirSync(join(temp, 'other-folder'))
  writeFileSync(join(temp, 'commonplace-pdf-5180-file'), 'not a folder of ours')
  await sweepTempFolders(temp, ownPrefix('5180'))
  expect(readdirSync(temp).sort()).toEqual(['commonplace-pdf-5180-file', 'other-folder'])
})

// Review finding 1: the e2e store (5181) starting must not delete a PDF the user's store (5180) is converting.
test('two stores sharing a temp folder each sweep only their own prefix', async () => {
  mkdirSync(join(temp, 'commonplace-pdf-5180-converting'))
  mkdirSync(join(temp, 'commonplace-pdf-5181-left-over'))
  mkdirSync(join(temp, 'commonplace-pdf-51801-other'))
  await sweepTempFolders(temp, ownPrefix('5181'))
  expect(readdirSync(temp).sort()).toEqual(['commonplace-pdf-5180-converting', 'commonplace-pdf-51801-other'])
})

test('a store makes its temp folders under its own port', () => {
  vi.stubEnv('COMMONPLACE_STORE_PORT', '5181')
  expect(ownPrefix()).toBe('commonplace-pdf-5181-')
  vi.unstubAllEnvs()
})

// TC-SEC-015 (F-8): stderr can carry the PDF's text and the temp path; neither reaches the error.
test('a failed conversion reports its exit code, never what Docling wrote to stderr', async () => {
  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  const path = join(temp, 'document.pdf')
  writeFileSync(path, Buffer.concat([SURVEY, Buffer.from('\n%FAKE_DOCLING_STDERR\n')]))
  const failure = (await doclingCli()(path).catch((error: unknown) => error)) as Error
  vi.unstubAllEnvs()
  expect(failure.message).toBe('Docling failed (exit code 1).')
  expect(failure.message + String(failure.stack)).not.toMatch(/SECRET-PART-TEXT|cleanup-test-/)
})

test('a conversion that runs past the timeout is stopped', async () => {
  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  // In a folder of its own, as the store makes, so the stand-in's docling.pid lands in `temp`.
  mkdirSync(join(temp, 'commonplace-pdf-timeout'))
  const path = join(temp, 'commonplace-pdf-timeout', 'document.pdf')
  writeFileSync(path, SLEEP)
  const failure = (await doclingCli({ timeout: 300 })(path).catch((error: unknown) => error)) as Error
  vi.unstubAllEnvs()
  expect(failure.message).toBe('Docling failed (signal SIGTERM).')
})

// TC-SEC-017: the real store process, stopped mid-conversion, then started again.
type Running = { child: ChildProcess; port: number }

async function startStore(env: Record<string, string>, port: number): Promise<Running> {
  const child = spawn(process.execPath, ['--no-warnings', 'server/store/main.ts'], { env: { ...process.env, ...env, COMMONPLACE_STORE_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => chunk.toString().includes('Commonplace store') && resolve())
    child.on('exit', (code) => reject(new Error(`store exited ${code}`)))
  })
  return { child, port }
}

function call(port: number, method: string, path: string, body?: Buffer): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = body ? { 'content-type': 'application/pdf', 'x-file-name': 'survey.pdf', host: 'localhost' } : { host: 'localhost' }
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ host: '127.0.0.1', port, method, path: `/api/store${path}`, headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('stopping the store kills Docling and removes its temp folder; the next start fails the note and sweeps', { timeout: 30_000 }, async () => {
  // The stand-in writes it beside its temp folder, which is in `temp`.
  const pidFile = join(temp, 'docling.pid')
  const env = { TMPDIR: temp, COMMONPLACE_DB: join(temp, 'store.duckdb'), COMMONPLACE_PYTHON: 'e2e/fixtures/fake-docling.mjs' }
  // One port for both starts: the second sweeps only folders made under its own port.
  const port = 20000 + Math.floor(Math.random() * 20000)
  const first = await startStore(env, port)
  const { body } = await call(first.port, 'POST', '/pdfs', SLEEP)
  await vi.waitFor(() => expect(existsSync(pidFile)).toBe(true), { timeout: 5000 })
  const pid = Number(readFileSync(pidFile, 'utf8'))
  expect(readdirSync(temp).filter((name) => name.startsWith('commonplace-pdf-'))).toHaveLength(1)
  first.child.kill('SIGTERM')
  await new Promise((resolve) => first.child.on('exit', resolve))
  expect(alive(pid)).toBe(false)
  expect(readdirSync(temp).filter((name) => name.startsWith('commonplace-pdf-'))).toEqual([])

  mkdirSync(join(temp, `commonplace-pdf-${port}-left-by-a-crash`))
  mkdirSync(join(temp, 'commonplace-pdf-1-another-store'))
  const second = await startStore(env, port)
  try {
    expect(readdirSync(temp).filter((name) => name.startsWith('commonplace-pdf-'))).toEqual(['commonplace-pdf-1-another-store'])
    expect((await call(second.port, 'GET', `/notes/${String(body.noteId)}/pdf`)).body).toMatchObject({ status: 'failed' })
  } finally {
    second.child.kill('SIGTERM')
    await new Promise((resolve) => second.child.on('exit', resolve))
  }
})
