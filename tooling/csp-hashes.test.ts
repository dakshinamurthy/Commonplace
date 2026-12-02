import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { demoCsp, withDemoCsp } from '../scripts/csp-hashes.mjs'

// TC-SEC-001 (F-1, M-1), the build-output half: the demo's CSP lists the hash of every inline block
// and never allows `'unsafe-inline'`. Expected hashes are computed here with node:crypto from the
// block text, which is what the CSP spec defines a hash to be.
const sha256 = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

const SCRIPT = 'console.error("a")'
const OTHER_SCRIPT = 'window.answer = 42'
const STYLE = 'body{margin:0}'

const page = (head: string, body = '') =>
  `<!doctype html><html><head><meta charset="UTF-8" />${head}</head><body>${body}</body></html>`

const directive = (csp: string, name: string): string =>
  csp.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? ''

describe('demoCsp', () => {
  it('lists the hash of the inline script and of the inline style', () => {
    const csp = demoCsp(page(`<style>${STYLE}</style><script type="module">${SCRIPT}</script>`))

    expect(directive(csp, 'script-src')).toBe(`script-src ${sha256(SCRIPT)}`)
    expect(directive(csp, 'style-src')).toBe(`style-src ${sha256(STYLE)}`)
  })

  it('lists every inline script, each by its own hash', () => {
    const csp = demoCsp(page(`<script>${SCRIPT}</script>`, `<script>${OTHER_SCRIPT}</script>`))

    expect(directive(csp, 'script-src')).toContain(sha256(SCRIPT))
    expect(directive(csp, 'script-src')).toContain(sha256(OTHER_SCRIPT))
  })

  it('hashes the block text exactly, so a changed block gets a different hash', () => {
    const before = demoCsp(page(`<script>${SCRIPT}</script>`))
    const after = demoCsp(page(`<script>${SCRIPT} </script>`))

    expect(before).not.toBe(after)
    expect(directive(after, 'script-src')).toContain(sha256(`${SCRIPT} `))
  })

  it("never allows 'unsafe-inline' or 'unsafe-eval', and closes the other doors (M-2)", () => {
    const csp = demoCsp(page(`<style>${STYLE}</style><script>${SCRIPT}</script>`))

    expect(csp).not.toContain('unsafe-inline')
    expect(csp).not.toMatch(/'unsafe-eval'/)
    for (const closed of ["default-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'"]) {
      expect(csp).toContain(closed)
    }
    expect(csp).toContain('img-src blob: data:')
  })

  it('refuses a page that still loads a script or stylesheet from a file, since the demo is one file', () => {
    expect(() => demoCsp(page('<script type="module" src="./app.js"></script>'))).toThrow(/external script/)
    expect(() => demoCsp(page('<link rel="stylesheet" href="./app.css">'))).toThrow(/external stylesheet/)
  })

  it('refuses a page with no inline script, which would mean the build did not inline the app', () => {
    expect(() => demoCsp(page(`<style>${STYLE}</style>`))).toThrow(/no inline script/)
  })
})

describe('withDemoCsp', () => {
  it('puts the policy in a meta tag after the charset and before the first script', () => {
    const html = withDemoCsp(page(`<style>${STYLE}</style><script>${SCRIPT}</script>`))

    const meta = html.indexOf('<meta http-equiv="Content-Security-Policy"')
    expect(meta).toBeGreaterThan(html.indexOf('<meta charset="UTF-8" />'))
    expect(meta).toBeLessThan(html.indexOf('<style>'))
    expect(meta).toBeLessThan(html.indexOf('<script>'))
    expect(html).toContain(`content="${demoCsp(html)}"`)
  })

  it('leaves the blocks themselves untouched, so their hashes still match', () => {
    const html = withDemoCsp(page(`<style>${STYLE}</style><script>${SCRIPT}</script>`))

    expect(html).toContain(`<script>${SCRIPT}</script>`)
    expect(html).toContain(`<style>${STYLE}</style>`)
  })

  it('refuses a page that already has a policy', () => {
    const once = withDemoCsp(page(`<script>${SCRIPT}</script>`))
    expect(() => withDemoCsp(once)).toThrow(/already has a Content-Security-Policy/)
  })
})
