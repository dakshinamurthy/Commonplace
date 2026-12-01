import { expect, type Page, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rulesFixture } from './fixtures/watch'
import { blankScreenshot } from './fixtures/upload'

// The built demo, opened from disk with no server (R-016, D-13). Runs on the `demo` project only.
const DEMO_FILE = resolve('dist-demo/commonplace-demo.html')
const DEMO_URL = `${pathToFileURL(DEMO_FILE).href}#/inbox`
const custom = { name: 'rules-custom-watch.md', mimeType: 'text/markdown', buffer: Buffer.from(rulesFixture('rules-custom-watch.md')) }

// Records every CSP violation and console error from the first byte of the page on.
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { cspViolations: seen })
    document.addEventListener('securitypolicyviolation', (event) => seen.push(`${event.violatedDirective} ${event.blockedURI}`))
  })
  return async () => [...problems, ...(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations))]
}

async function addDemoNote(page: Page, title: string): Promise<void> {
  await page.getByLabel('Demo note title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add demo note' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

// E2E-009 / TC-009 (R-016, UF-010): the demo works on file:// with embedded rules and no upload.
test.describe('E2E-009 standalone demo on file://', () => {
  test('shows the demo banner and no CSP violation, and refuses upload without storing anything', async ({ page }) => {
    const problems = await watchForViolations(page)
    await page.goto(DEMO_URL)

    await expect(page.getByText(/demo: do not store sensitive screenshots/i)).toBeVisible()
    await expect(page.getByLabel('Upload screenshot')).toBeDisabled()
    await expect(page.getByText('Upload needs the served app')).toBeVisible()
    // A disabled control cannot be driven, so the attempt may be refused by the browser itself.
    await page.getByLabel('Upload screenshot').setInputFiles(blankScreenshot(), { timeout: 2000 }).catch(() => undefined)
    await expect(page.getByRole('heading', { name: 'Drafts (0)' })).toBeVisible()
    await expect(page.getByText('Review draft')).toHaveCount(0)
    expect(await problems()).toEqual([])
  })

  test('classifies a demo note with the embedded rules, with no server', async ({ page }) => {
    const problems = await watchForViolations(page)
    await page.goto(DEMO_URL)

    await addDemoNote(page, 'Agent talk')
    await page.getByRole('button', { name: 'Worth watching?' }).click()
    await page.getByLabel('Goal', { exact: true }).fill('learn agent loops')
    await page.getByLabel('Reviewed', { exact: true }).selectOption('metadata')
    await page.getByRole('button', { name: 'Classify' }).click()

    const verdict = page.getByRole('region', { name: 'Verdict' })
    await expect(verdict).toContainText('Not enough evidence')
    await expect(verdict).toContainText('Only metadata was reviewed for "learn agent loops"')
    expect(await problems()).toEqual([])
  })

  test('a custom rules file can still be loaded and then decides the verdict', async ({ page }) => {
    await page.goto(DEMO_URL)
    await addDemoNote(page, 'Agent talk')
    await page.getByRole('button', { name: 'Worth watching?' }).click()
    await page.getByLabel('Goal', { exact: true }).fill('g')
    await page.getByLabel('Reviewed', { exact: true }).selectOption('metadata')

    await page.getByLabel('Load rules file').setInputFiles(custom)
    await page.getByRole('button', { name: 'Classify' }).click()

    await expect(page.getByText('Using custom rules from rules-custom-watch.md (this tab only)')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Verdict' })).toContainText('Custom says watch')
  })

  test('keeps its notes in its own database, apart from the served app', async ({ page }) => {
    await page.goto(DEMO_URL)
    await addDemoNote(page, 'Agent talk')

    const names = await page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name))

    expect(names).toEqual(['commonplace-demo'])
  })
})

// TC-SEC-001 (F-1, M-1), demo half: the hash policy is enforced by the browser, and an insecure
// context gets its message (M-15).
test.describe('TC-SEC-001 demo CSP in the browser', () => {
  test('a demo file whose script was changed after the build is blocked, and nothing runs', async ({ page }, testInfo) => {
    const tampered = testInfo.outputPath('tampered-demo.html')
    writeFileSync(tampered, readFileSync(DEMO_FILE, 'utf8').replace('<script type="module" crossorigin>', '<script type="module" crossorigin>;'))
    const problems = await watchForViolations(page)

    await page.goto(`${pathToFileURL(tampered).href}#/inbox`)

    await expect.poll(async () => (await problems()).some((problem) => problem.includes('script-src'))).toBe(true)
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })

  test('an insecure context shows "Open over HTTPS or localhost"', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }))

    await page.goto(DEMO_URL)

    await expect(page.getByText('Open over HTTPS or localhost')).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })
})
