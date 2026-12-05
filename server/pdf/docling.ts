import { execFile } from 'node:child_process'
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

function python(): string {
  return resolvePath(process.env.COMMONPLACE_PYTHON ?? '.venv/bin/python')
}

export function doclingCli(): Docling {
  return (pdfPath) =>
    new Promise((resolve, reject) => {
      execFile(python(), [SCRIPT, pdfPath], { timeout: ONE_HOUR, maxBuffer: MAX_OUTPUT }, (error, stdout, stderr) => {
        if (error) return reject(new Error(`Docling failed: ${error.message} ${String(stderr).slice(-1000)}`))
        try {
          resolve(convertedOf(JSON.parse(stdout)))
        } catch (failure) {
          reject(failure)
        }
      })
    })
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
