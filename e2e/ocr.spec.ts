import { expect, test } from '@playwright/test'
import { blankScreenshot, storedCounts, upload } from './fixtures/upload'
import { guideAgent, hostile } from './fixtures/textImage'

// The real bundled OCR worker reads the image, so the first read in a page takes a few seconds.
const OCR_WAIT = { timeout: 60_000 }
test.describe.configure({ timeout: 90_000 })

// E2E-001, steps 1-3 (search is T-006): the screenshot's text and link show in the draft, the link
// opens safely, and Keep makes a note that still has them (R-002, R-003, M-7).
test('E2E-001 steps 1-3: OCR text and a safe link appear in the draft and survive Keep', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()

  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  const link = page.getByRole('link', { name: 'https://example.com/guide' })
  await expect(link).toHaveAttribute('href', 'https://example.com/guide')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

  await page.getByLabel('Title', { exact: true }).fill('Agent guide')
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByText(/Agent guide/).first()).toBeVisible()
  // The address is a link twice on the note: in its text, and in its list of URLs.
  const kept = page.getByRole('list', { name: 'URLs', exact: true }).getByRole('link', { name: 'https://example.com/guide' })
  await expect(kept).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.locator('.note-text').getByRole('link', { name: 'https://example.com/guide' })).toHaveAttribute('href', 'https://example.com/guide')
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
})

// E2E-011 / TC-011: an image with no text says so, and can still be kept (R-002).
test('E2E-011 an image with no text shows "No text found" and can be kept', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())

  await expect(page.getByText('No text found')).toBeVisible(OCR_WAIT)
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue('')

  await page.getByLabel('Title', { exact: true }).fill('Blank')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('heading', { name: 'Blank' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Original screenshot' })).toBeVisible()
})

// UF-SEC-1 (F-7, M-7): text that is a script address is shown as text and is never a link.
test('a screenshot whose text is javascript:alert(1) shows it as text, with no link', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, await hostile(page))

  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/javascript/i, OCR_WAIT)
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(0)
  await expect(page.getByLabel('Links')).toHaveCount(0)
})

// E2E-020 / TC-SEC-008: while uploading and reading, nothing is requested from another origin and
// the CSP is not violated (F-8, M-8). Meaningful on the production build, which sends the CSP.
test('E2E-020 only this origin is contacted during upload and OCR, with no CSP violations', async ({ page, baseURL }) => {
  const requests: string[] = []
  const violations: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      ;(window as unknown as { __violations: string[] }).__violations ??= []
      ;(window as unknown as { __violations: string[] }).__violations.push(`${event.violatedDirective} ${event.blockedURI}`)
    })
  })
  const consoleErrors: string[] = []
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))

  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  violations.push(...(await page.evaluate(() => (window as unknown as { __violations?: string[] }).__violations ?? [])))

  const web = requests.filter((url) => /^https?:/.test(url))
  expect(web.filter((url) => !url.startsWith(`${baseURL}/`))).toEqual([])
  // It really was the bundled files that did the work.
  expect(web.some((url) => url.endsWith('/ocr/worker.min.js'))).toBe(true)
  expect(web.some((url) => url.endsWith('/ocr/eng.traineddata.gz'))).toBe(true)
  expect(violations).toEqual([])
  expect(consoleErrors).toEqual([])
})

// TC-SEC-010, in the browser: Discard while OCR is running leaves no draft and no image, even after
// the read would have finished (F-10, M-10).
test('Discard during OCR leaves nothing behind, even after the reading would have finished', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible()

  await page.getByRole('button', { name: 'Discard' }).click()
  await page.waitForTimeout(8000)

  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
  await expect(page.getByText('Review draft')).toHaveCount(0)
})
