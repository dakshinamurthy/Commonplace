import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// TC-SEC-001 on build output (F-1, M-1): the served build is made into a temporary folder and
// inspected as files, the way a reviewer would. The standalone demo build was removed with the
// move to the DuckDB store, which a file opened from disk cannot reach.
const OUT = mkdtempSync(join(tmpdir(), 'commonplace-build-'))
const SERVED_DIR = join(OUT, 'served')
// A line only the removed viewing rules had: Worth watching? is out of this version, so no build
// may carry its rules text.
const RULES_MARKER = 'Only metadata was reviewed for'

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
const readAll = (dir: string): string => filesIn(dir).map((name) => readFileSync(join(dir, name), 'utf8')).join('\n')
// Pages are hundreds of KB, so a failed check names the text it looked for instead of printing the page.
const has = (page: string, text: string): boolean => page.includes(text)
// The served page's meta is written by Vite with HTML entities (`&#39;` for a quote); the browser reads it decoded.
const policyOf = (html: string): string =>
  (/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
const sourcesOf = (policy: string, name: string): string[] =>
  (policy.split(';').map((part) => part.trim().split(/\s+/)).find(([directive]) => directive === name) ?? []).slice(1)

beforeAll(async () => {
  await build({ configFile: 'vite.config.ts', logLevel: 'silent', build: { outDir: SERVED_DIR, copyPublicDir: false } })
}, 60_000)

afterAll(() => rmSync(OUT, { recursive: true, force: true }))

describe('TC-SEC-001 the served build keeps its CSP, and nothing of the demo', () => {
  it('has a CSP meta with self-only scripts and styles, never unsafe-inline or unsafe-eval', () => {
    const policy = policyOf(readFileSync(join(SERVED_DIR, 'index.html'), 'utf8'))

    expect(sourcesOf(policy, 'script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"])
    expect(sourcesOf(policy, 'style-src')).toEqual(["'self'"])
    expect(policy).not.toContain('unsafe-inline')
    expect(policy).not.toMatch(/'unsafe-eval'/)
  })

  it('has no inline script or style block, so its policy needs no hashes', () => {
    const html = readFileSync(join(SERVED_DIR, 'index.html'), 'utf8')

    expect(/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'an inline script').toBe(false)
    expect(/<style[\s>]/.test(html), 'an inline style').toBe(false)
  })

  it('does not embed the rules or use the demo database name', () => {
    const everything = readAll(SERVED_DIR)

    expect(has(everything, RULES_MARKER), 'the rules text is embedded').toBe(false)
    expect(has(everything, 'commonplace-demo'), 'the demo database name').toBe(false)
  })
})
