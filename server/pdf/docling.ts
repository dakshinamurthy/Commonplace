import { type ChildProcess, execFile } from 'node:child_process'
import { resolve as resolvePath } from 'node:path'

// Runs Docling on one PDF through `convert.py` (issue #32: Docling is Python, the store is Node), the
// way the store runs `claude`: a fixed program and script, the file path as the one argument, never
// a shell. The Python is the project's .venv, where Docling is installed (2026-12-05: kept out of
// the user's own Python); COMMONPLACE_PYTHON points tests at a stand-in, so they need no Docling.

export type Part = { headings: string[]; text: string }
export type Converted = { kind: 'parts'; title: string | undefined; pages: number; parts: Part[] } | { kind: 'notext' }
export type Docling = (pdfPath: string) => Promise<Converted>

const SCRIPT = new URL('./convert.py', import.meta.url).pathname
// No page or size limit (the user's choice), so the only guard is against a run that never ends.
const ONE_HOUR = 60 * 60 * 1000
const MAX_OUTPUT = 256 * 1024 * 1024
// Running children, so a stopping store can kill them rather than leave one running for an hour (F-7).
const running = new Set<ChildProcess>()

function python(): string {
  return resolvePath(process.env.COMMONPLACE_PYTHON ?? '.venv/bin/python')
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
      const child = execFile(python(), [SCRIPT, pdfPath], { timeout, maxBuffer: MAX_OUTPUT }, (error, stdout) => {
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
