import { type ChildProcess, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'

// Runs Docling on one PDF through `convert.py` (issue #32: Docling is Python, the store is Node), the
// way the store runs `claude`: a fixed program and script, the file path as the one argument, never
// a shell. The Python is the project's .venv, made by `npm run pdf:setup` (D-11, D-20; kept out of
// the user's own Python); COMMONPLACE_PYTHON points tests at a stand-in, so they need no Docling.

export type Part = { headings: string[]; text: string }
export type Converted = { kind: 'parts'; title: string | undefined; pages: number; parts: Part[] } | { kind: 'notext' }
export type Docling = (pdfPath: string) => Promise<Converted>

const SCRIPT = new URL('./convert.py', import.meta.url).pathname
// The .venv and the models are the repo's, wherever the store was started from (D-18, TC-035).
const REPO_ROOT = resolvePath(new URL('../..', import.meta.url).pathname)
// Where `npm run pdf:setup` downloads Docling's models and the tokenizer; git-ignored (D-20).
const MODELS = join(REPO_ROOT, '.models')
// No page or size limit (the user's choice), so the only guard is against a run that never ends.
const ONE_HOUR = 60 * 60 * 1000
const MAX_OUTPUT = 256 * 1024 * 1024
// Running children, so a stopping store can kill them rather than leave one running for an hour (F-7).
const running = new Set<ChildProcess>()

export function pythonPath(): string {
  return resolvePath(REPO_ROOT, process.env.COMMONPLACE_PYTHON ?? '.venv/bin/python')
}

// Written by `npm run pdf:setup` as its very last step, after the models match SHA256SUMS. The .venv
// is made first, so a setup that stopped at the install, audit or download leaves a Python that
// cannot convert; only the marker says setup finished (review finding 2, F-12).
export const SETUP_MARKER = '.models/.setup-complete'
const REQUIREMENTS = new URL('./requirements.txt', import.meta.url).pathname

// The requirements' hash, so changed pins mean setup must run again. scripts/pdf-setup.mjs writes
// the same text; it is a script outside the server, so it computes it itself.
export function setupMarkerText(): string {
  return createHash('sha256').update(readFileSync(REQUIREMENTS)).digest('hex') + '\n'
}

export function pdfSetupIsComplete(root: string): boolean {
  const marker = join(root, SETUP_MARKER)
  if (!existsSync(join(root, '.venv/bin/python')) || !existsSync(join(root, '.models/docling')) || !existsSync(marker)) return false
  return readFileSync(marker, 'utf8') === setupMarkerText()
}

// Checked before an upload is read, so a PDF sent before setup records nothing (D-21, F-12). A
// COMMONPLACE_PYTHON stand-in (tests, e2e) needs no models, so only its existence is checked.
export function doclingIsSetUp(): boolean {
  if (process.env.COMMONPLACE_PYTHON !== undefined) return existsSync(pythonPath())
  return pdfSetupIsComplete(REPO_ROOT)
}

// Only what Python needs, and offline: a parser bug in a hostile PDF finds no keys or tokens in its
// environment and cannot reach the network for models (D-18, security F-4).
function childEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { HF_HOME: MODELS, HF_HUB_OFFLINE: '1' }
  if (process.env.PATH !== undefined) env.PATH = process.env.PATH
  if (process.env.HOME !== undefined) env.HOME = process.env.HOME
  return env
}

// Only the exit code or signal: stderr and execFile's own message can carry the PDF's text and
// the temp path, which never go to the log (security F-8).
function failed(error: { code?: unknown; signal?: unknown }): Error {
  if (typeof error.code === 'number') return new Error(`Docling failed (exit code ${error.code}).`)
  if (typeof error.signal === 'string') return new Error(`Docling failed (signal ${error.signal}).`)
  return new Error(`Docling failed (${typeof error.code === 'string' ? error.code : 'unknown reason'}).`)
}

// `timeout` is for tests, which prove the timeout path with a stand-in that sleeps.
export function doclingCli({ timeout = ONE_HOUR }: { timeout?: number } = {}): Docling {
  return (pdfPath) =>
    new Promise((resolve, reject) => {
      const child = execFile(pythonPath(), [SCRIPT, pdfPath], { timeout, maxBuffer: MAX_OUTPUT, env: childEnvironment() }, (error, stdout) => {
        running.delete(child)
        if (error) return reject(failed(error))
        try {
          resolve(convertedOf(parsed(stdout)))
        } catch (failure) {
          reject(failure)
        }
      })
      running.add(child)
    })
}

// SIGKILL: a native parser busy on a hostile file may not stop for SIGTERM.
export function killRunningDoclings(): void {
  for (const child of running) child.kill('SIGKILL')
}

// JSON.parse's own message quotes the text it choked on, which is the PDF's (F-8).
function parsed(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    throw new Error('Docling printed something that is not JSON.')
  }
}

// What convert.py printed, checked like any input before it reaches the store.
export function convertedOf(printed: unknown): Converted {
  const body = (printed ?? {}) as { noText?: unknown; title?: unknown; pages?: unknown; parts?: unknown }
  if (body.noText === true) return { kind: 'notext' }
  if (!Array.isArray(body.parts) || !body.parts.every(isPart)) throw new Error('Docling printed no parts.')
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : undefined
  return { kind: 'parts', title, pages: Number(body.pages) || 0, parts: body.parts }
}

function isPart(part: unknown): part is Part {
  const { headings, text } = (part ?? {}) as Partial<Part>
  return typeof text === 'string' && Array.isArray(headings) && headings.every((heading) => typeof heading === 'string')
}
