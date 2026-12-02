import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// The README tells hosts which headers to send; it must name exactly what the served build sends.
const documentedHeader = (name: string): string =>
  new RegExp(`^${name}: (.*)$`, 'm').exec(readFileSync('README.md', 'utf8'))?.[1] ?? ''

// E2E-019 / TC-SEC-002: the served build sends the security headers (F-2, M-2). Runs on the
// `preview` project only: the dev server has no production CSP (F-16, M-16).
test.describe('E2E-019 headers and framing', () => {
  test('GET / sends the CSP, nosniff and no-referrer headers', async ({ request }) => {
    const response = await request.get('/')
    const headers = response.headers()

    const csp = headers['content-security-policy'] ?? ''
    expect(csp).toContain("frame-ancestors 'none'")
    for (const directive of [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "worker-src 'self'",
      "img-src 'self' blob: data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
      "style-src 'self'",
    ]) {
      expect(csp).toContain(directive)
    }
    // M-8: the OCR worker starts from its own file, so `blob:` workers are not allowed.
    expect(csp).not.toMatch(/worker-src[^;]*blob:/)
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['referrer-policy']).toBe('no-referrer')
  })

  test('the README documents exactly the headers the served build sends', async ({ request }) => {
    const headers = (await request.get('/')).headers()

    expect(documentedHeader('Content-Security-Policy')).toBe(headers['content-security-policy'])
    expect(documentedHeader('X-Content-Type-Options')).toBe(headers['x-content-type-options'])
    expect(documentedHeader('Referrer-Policy')).toBe(headers['referrer-policy'])
  })

  test('the built page carries the same CSP in a meta tag, without script or style blocks', async ({ request }) => {
    const html = await (await request.get('/')).text()

    expect(html).toMatch(/<meta http-equiv="Content-Security-Policy"/)
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/)
    expect(html).not.toMatch(/<style[\s>]/)
  })

  test('a hostile page cannot show the app in a frame', async ({ page, baseURL }) => {
    await page.setContent(`<iframe id="victim" src="${baseURL}/"></iframe>`)
    await page.waitForTimeout(1000)

    const frame = page.frames().find((candidate) => candidate !== page.mainFrame())
    // A frame the browser refused to render becomes Chrome's error document, with none of our text.
    expect(frame?.url()).toBe('chrome-error://chromewebdata/')
    expect(await frame?.getByText('Inbox').count()).toBe(0)
  })
})
