import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, test } from 'vitest'

// The stand-in for Docling (e2e/fixtures/fake-docling.mjs) chooses its recording by a marker in the
// PDF's bytes (T-008), so the e2e tests for lists, captions and hostile text replay the right one.
const FIXTURES = resolve(import.meta.dirname, '../../e2e/fixtures')
const run = promisify(execFile)
let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'fake-docling-test-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

async function replay(pdf: Buffer): Promise<string> {
  const file = join(folder, 'in.pdf')
  writeFileSync(file, pdf)
  const { stdout } = await run(process.execPath, [join(FIXTURES, 'fake-docling.mjs'), 'convert.py', file])
  return stdout
}

const recording = (name: string) => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as unknown
const survey = readFileSync(join(FIXTURES, 'survey.pdf'))

test('structure.pdf replays the recording real Docling made of it', async () => {
  expect(JSON.parse(await replay(readFileSync(join(FIXTURES, 'structure.pdf'))))).toEqual(recording('structure.docling.json'))
})

test('a PDF marked INJECTED_FIXTURE replays the hostile recording', async () => {
  const marked = Buffer.concat([survey, Buffer.from('\n%INJECTED_FIXTURE\n')])
  expect(JSON.parse(await replay(marked))).toEqual(recording('survey.injected.docling.json'))
})

test('any other PDF still replays survey.docling.json', async () => {
  expect(JSON.parse(await replay(survey))).toEqual(recording('survey.docling.json'))
})
