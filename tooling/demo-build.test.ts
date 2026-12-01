import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// TC-034 and TC-SEC-001 on build output (R-016, D-13, F-1, M-1): both builds are made into
// temporary folders and inspected as files, the way a reviewer would.
const OUT = mkdtempSync(join(tmpdir(), 'commonplace-build-'))
const DEMO_DIR = join(OUT, 'demo')
const SERVED_DIR = join(OUT, 'served')
const DEFAULT_RULES = readFileSync('public/rules/viewing-rules.md', 'utf8')
// A line only the rules file has, so finding it in the page means the file's text was embedded.
const RULES_MARKER = 'Only metadata was reviewed for'

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
const readAll = (dir: string): string => filesIn(dir).map((name) => readFileSync(join(dir, name), 'utf8')).join('\n')
// Pages are hundreds of KB, so a failed check names the text it looked for instead of printing the page.
const has = (page: string, text: string): boolean => page.includes(text)
const sha256 = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`
// The served page's meta is written by Vite with HTML entities (`&#39;` for a quote); the browser reads it decoded.
const policyOf = (html: string): string =>
  (/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
const sourcesOf = (policy: string, name: string): string[] =>
  (policy.split(';').map((part) => part.trim().split(/\s+/)).find(([directive]) => directive === name) ?? []).slice(1)

beforeAll(async () => {
  await build({ configFile: 'vite.demo.config.ts', logLevel: 'silent', build: { outDir: DEMO_DIR } })
  await build({ configFile: 'vite.config.ts', logLevel: 'silent', build: { outDir: SERVED_DIR, copyPublicDir: false } })
}, 60_000)

afterAll(() => rmSync(OUT, { recursive: true, force: true }))

describe('TC-034 the demo build is one self-contained file', () => {
  it('is a single HTML file with no script or stylesheet loaded from elsewhere', () => {
    expect(filesIn(DEMO_DIR)).toEqual(['commonplace-demo.html'])
    const html = readFileSync(join(DEMO_DIR, 'commonplace-demo.html'), 'utf8')

    expect(/<script[^>]*\bsrc=/.test(html), 'a script with src').toBe(false)
    expect(/<link[^>]*rel=["']?stylesheet/.test(html), 'a stylesheet link').toBe(false)
  })

  it('embeds the default rules as text, takes its database name from the demo, and says why upload is off', () => {
    const html = readFileSync(join(DEMO_DIR, 'commonplace-demo.html'), 'utf8')

    expect(DEFAULT_RULES).toContain(RULES_MARKER)
    expect(has(html, RULES_MARKER), 'the rules text is embedded').toBe(true)
    expect(has(html, 'commonplace-demo'), 'the demo database name').toBe(true)
    expect(has(html, 'Upload needs the served app'), 'the upload message').toBe(true)
  })

  it('carries no OCR files, because the demo has no OCR (security E-1)', () => {
    expect(filesIn(DEMO_DIR).filter((name) => /ocr|\.wasm|traineddata/i.test(name))).toEqual([])
  })
})

describe('TC-SEC-001 the demo CSP is hash-based and matches the inlined blocks (F-1, M-1)', () => {
  const html = (): string => readFileSync(join(DEMO_DIR, 'commonplace-demo.html'), 'utf8')

  it('never allows unsafe-inline or unsafe-eval', () => {
    const policy = policyOf(html())

    expect(policy).not.toBe('')
    expect(policy).not.toContain('unsafe-inline')
    expect(policy).not.toMatch(/'unsafe-eval'/)
  })

  it('lists exactly the hashes of the inline scripts and styles, and no others', () => {
    const page = html()
    const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => sha256(match[1] ?? ''))
    const styles = [...page.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => sha256(match[1] ?? ''))
    const policy = policyOf(page)

    expect(scripts.length).toBeGreaterThan(0)
    expect(styles.length).toBeGreaterThan(0)
    expect(sourcesOf(policy, 'script-src')).toEqual(scripts)
    expect(sourcesOf(policy, 'style-src')).toEqual(styles)
  })

  it('opens no door to the network, frames, forms or plugins', () => {
    const policy = policyOf(html())

    for (const directive of ["default-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'"]) {
      expect(policy).toContain(directive)
    }
    expect(policy).not.toMatch(/https?:|\*/)
  })
})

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
