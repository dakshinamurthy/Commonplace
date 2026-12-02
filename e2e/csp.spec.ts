import { expect, test } from '@playwright/test'

// TC-SEC-001 (F-1, F-15), served half: the production build loads under its CSP with no violation,
// and an insecure context gets "Open over HTTPS or localhost" (M-15). The demo half is in
// demo.spec.ts. Runs on the `preview` project only: the dev server has no production CSP (F-16, M-16).
test.describe('TC-SEC-001 served build CSP', () => {
  test('the app loads and works with zero CSP violations and no console errors', async ({ page }) => {
    const problems: string[] = []
    page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
    page.on('pageerror', (error) => problems.push(error.message))
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => console.error(`CSP ${event.violatedDirective} ${event.blockedURI}`))
    })

    await page.goto('/')
    await page.getByRole('navigation').getByRole('link', { name: 'Notes' }).click()
    await page.goto('/#/graph') // hidden from the tabs in this version, still served

    await expect(page.getByText('No notes yet — upload a screenshot')).toBeVisible()
    expect(problems).toEqual([])
  })

  test('the served policy has no unsafe-inline or unsafe-eval, and the page has no inline blocks', async ({ request }) => {
    const response = await request.get('/')
    const policy = response.headers()['content-security-policy'] ?? ''
    const html = await response.text()

    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
    expect(policy).toContain("style-src 'self'")
    expect(policy).not.toContain('unsafe-inline')
    expect(policy).not.toContain("'unsafe-eval'")
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/)
  })

  test('an insecure context shows "Open over HTTPS or localhost"', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }))

    await page.goto('/')

    await expect(page.getByText('Open over HTTPS or localhost')).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })
})
