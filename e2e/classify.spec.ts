import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, upload } from './fixtures/upload'

// Pre-condition of E2E-005: one note open, made through the UI (upload, then Keep).
async function keepNote(page: Page): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill('Agent talk')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'Agent talk' })).toBeVisible()
}

async function fillSkimFindings(page: Page): Promise<void> {
  await page.getByLabel('Goal', { exact: true }).fill('learn agent loops')
  await page.getByLabel('Reviewed', { exact: true }).selectOption('transcript')
  await page.getByLabel('Segment start', { exact: true }).fill('10:38')
  await page.getByLabel('Segment end', { exact: true }).fill('16:40')
  await page.getByLabel('Off-goal', { exact: true }).check()
  await page.getByRole('button', { name: 'Add claim' }).click()
  await page.getByLabel('Claim 1 text', { exact: true }).fill('10x faster')
  await page.getByLabel('Claim 1 timestamp', { exact: true }).fill('12:01')
  await page.getByLabel('Claim 1 status', { exact: true }).selectOption('unverified')
}

// E2E-005 / TC-005 (R-011, R-012, R-013): findings give the verdict Skim and a separate claim list.
test('findings are classified as Skim, with the claim listed apart from the verdict', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await keepNote(page)

  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await expect(page.getByText('Based on your findings')).toBeVisible()
  await fillSkimFindings(page)
  await page.getByRole('button', { name: 'Classify' }).click()

  const verdict = page.getByRole('region', { name: 'Verdict' })
  await expect(verdict).toContainText('Skim · 10:38–16:40')
  await expect(verdict).toContainText('learn agent loops')
  await expect(verdict).toContainText('transcript')
  const claims = page.getByRole('region', { name: 'Claim support' })
  await expect(claims.getByText('10x faster · 12:01 · unverified')).toBeVisible()
  await expect(verdict).not.toContainText('10x faster')
  expect(errors).toEqual([])
})

// TC-028 at the screen: the findings are kept on the note across a reload.
test('findings are kept on the note after a reload', async ({ page }) => {
  await keepNote(page)
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await fillSkimFindings(page)
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(page.getByRole('region', { name: 'Verdict' })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Worth watching?' }).click()

  await expect(page.getByLabel('Goal', { exact: true })).toHaveValue('learn agent loops')
  await expect(page.getByLabel('Segment start', { exact: true })).toHaveValue('10:38')
  await expect(page.getByLabel('Claim 1 text', { exact: true })).toHaveValue('10x faster')
})

// TC-SEC-012 at the screen: findings over a cap are refused with a message and nothing is saved.
test('a goal over 500 characters is refused', async ({ page }) => {
  await keepNote(page)
  await page.getByRole('button', { name: 'Worth watching?' }).click()

  await page.getByLabel('Goal', { exact: true }).fill('x'.repeat(501))
  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByRole('alert')).toHaveText('Goal can be at most 500 characters.')
  await expect(page.getByRole('region', { name: 'Verdict' })).toHaveCount(0)
})

// R-012 with a hostile reference: a javascript: URL is refused, and hostile claim text is only text.
test('a javascript: reference is refused and claim text is shown as text', async ({ page }) => {
  await keepNote(page)
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await page.getByLabel('Goal', { exact: true }).fill('g')
  await page.getByLabel('Reference URL', { exact: true }).fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(page.getByRole('alert')).toHaveText('Reference URL must start with http:// or https://.')

  const hostile = '<img src=x onerror=alert(1)>'
  await page.getByLabel('Reference URL', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Add claim' }).click()
  await page.getByLabel('Claim 1 text', { exact: true }).fill(hostile)
  await page.getByLabel('Claim 1 timestamp', { exact: true }).fill('00:05')
  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByRole('region', { name: 'Claim support' }).getByText(hostile)).toBeVisible()
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
})

// TC-029 at the screen: a reference with little added value sends the reviewer to the source,
// and the URL is a checked link.
test('Go to the source shows the reference as a link', async ({ page }) => {
  await keepNote(page)
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await page.getByLabel('Goal', { exact: true }).fill('g')
  await page.getByLabel('Reviewed', { exact: true }).selectOption('transcript')
  await page.getByLabel('Reference URL', { exact: true }).fill('https://example.com/guide')
  await page.getByLabel('What it supports', { exact: true }).fill('the whole claim')
  await page.getByLabel('Added value', { exact: true }).selectOption('low')
  await page.getByRole('button', { name: 'Classify' }).click()

  const verdict = page.getByRole('region', { name: 'Verdict' })
  await expect(verdict).toContainText('Go to the source')
  await expect(verdict.getByRole('link', { name: 'https://example.com/guide' })).toHaveAttribute('rel', 'noopener noreferrer')
})
