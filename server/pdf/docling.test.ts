// How the store starts Docling: which Python, with which arguments and environment (D-18, F-4).
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { doclingCli, pdfSetupIsComplete, pythonPath, SETUP_MARKER, setupMarkerText } from './docling.ts'

const REPO_ROOT = resolve(import.meta.dirname, '../..')
let temp: string

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'docling-test-'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(temp, { recursive: true, force: true })
})

// TC-035: the store may be started from anywhere; the .venv is the project's.
test('without COMMONPLACE_PYTHON, Python is the repo .venv whatever the working folder', () => {
  vi.stubEnv('COMMONPLACE_PYTHON', undefined)
  vi.spyOn(process, 'cwd').mockReturnValue(temp)
  expect(pythonPath()).toBe(join(REPO_ROOT, '.venv/bin/python'))
})

test('COMMONPLACE_PYTHON still overrides it, relative to the repo root', () => {
  vi.spyOn(process, 'cwd').mockReturnValue(temp)
  vi.stubEnv('COMMONPLACE_PYTHON', 'e2e/fixtures/fake-docling.mjs')
  expect(pythonPath()).toBe(join(REPO_ROOT, 'e2e/fixtures/fake-docling.mjs'))
  vi.stubEnv('COMMONPLACE_PYTHON', '/opt/python')
  expect(pythonPath()).toBe('/opt/python')
})

// Review finding 2 (F-12): a pdf:setup that stopped after making the .venv must not count as set up.
function halfSetUpRepo(): string {
  mkdirSync(join(temp, '.venv/bin'), { recursive: true })
  writeFileSync(join(temp, '.venv/bin/python'), '')
  mkdirSync(join(temp, '.models/docling'), { recursive: true })
  return temp
}

test('a .venv and models without the setup marker are not set up', () => {
  expect(pdfSetupIsComplete(halfSetUpRepo())).toBe(false)
})

test('the marker for the current requirements makes it set up', () => {
  writeFileSync(join(halfSetUpRepo(), SETUP_MARKER), setupMarkerText())
  expect(pdfSetupIsComplete(temp)).toBe(true)
})

test('a marker from older requirements, or no models folder, is not set up', () => {
  writeFileSync(join(halfSetUpRepo(), SETUP_MARKER), 'an older hash\n')
  expect(pdfSetupIsComplete(temp)).toBe(false)
  writeFileSync(join(temp, SETUP_MARKER), setupMarkerText())
  rmSync(join(temp, '.models/docling'), { recursive: true })
  expect(pdfSetupIsComplete(temp)).toBe(false)
})

// A stand-in Python that reports, as one part's text, the arguments and environment it was given.
function reportingPython(): string {
  const path = join(temp, 'report-python.mjs')
  const report = 'JSON.stringify({ argv: process.argv.slice(2), env: process.env })'
  writeFileSync(path, `#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({ parts: [{ headings: [], text: ${report} }] }))\n`)
  chmodSync(path, 0o755)
  return path
}

// TC-SEC-006 (F-4): the child gets the script and the file, and no secret from the store's own
// environment; it runs offline with the repo's models.
test('Docling gets exactly convert.py and the file, and only PATH, HOME, HF_HOME and HF_HUB_OFFLINE', async () => {
  vi.stubEnv('COMMONPLACE_PYTHON', reportingPython())
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-secret')
  vi.stubEnv('GITHUB_TOKEN', 'ghp-secret')
  vi.stubEnv('SOME_TOKEN', 'secret')
  const pdf = join(temp, 'document.pdf')
  const converted = await doclingCli()(pdf)
  if (converted.kind !== 'parts') throw new Error('expected parts')
  const { argv, env } = JSON.parse(converted.parts[0]!.text) as { argv: string[]; env: Record<string, string> }

  expect(argv).toEqual([join(REPO_ROOT, 'server/pdf/convert.py'), pdf])
  // macOS adds __CF_USER_TEXT_ENCODING to every process it starts; it is not from the store.
  const given = Object.fromEntries(Object.entries(env).filter(([name]) => name !== '__CF_USER_TEXT_ENCODING'))
  expect(given).toEqual({ PATH: process.env.PATH, HOME: process.env.HOME, HF_HOME: join(REPO_ROOT, '.models'), HF_HUB_OFFLINE: '1' })
})

test('convert.py passes a Path and never turns on remote services', () => {
  const source = readFileSync(join(REPO_ROOT, 'server/pdf/convert.py'), 'utf8')
  expect(source).not.toMatch(/enable_remote_services/)
  expect(source).toMatch(/Path\(sys\.argv\[1\]\)/)
})
