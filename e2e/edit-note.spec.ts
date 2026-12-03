import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, upload } from './fixtures/upload'

// Pre-condition of E2E-002: a note "Agent guide" made through the UI (upload, then Keep).
async function keepAgentGuide(page: Page): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill('Agent guide')
  await page.getByLabel('Text', { exact: true }).fill('Original body')
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'Agent guide' })).toBeVisible()
}

async function openEditor(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Edit note', exact: true }).click()
}

// E2E-002 / TC-002 (R-004, R-005): an edit survives a reload.
test('an edited note keeps its changes after a reload', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await keepAgentGuide(page)

  await openEditor(page)
  await page.getByLabel('Text', { exact: true }).fill('Edited body')
  await page.getByLabel('Title', { exact: true }).fill('Agent guide v2')
  await page.getByLabel('Tags', { exact: true }).fill('New-Tag, demo')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/v2')
  await page.getByRole('button', { name: 'Save' }).click()

  await expectEditedNote(page)
  await page.reload()
  await expectEditedNote(page)
  expect(errors).toEqual([])
})

async function expectEditedNote(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Agent guide v2' })).toBeVisible()
  await expect(page.getByText('Edited body')).toBeVisible()
  await expect(page.getByText('Tags: new-tag, demo')).toBeVisible()
  const link = page.getByRole('link', { name: 'https://example.com/v2' })
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByRole('link', { name: 'https://example.com/guide' })).toHaveCount(0)
  await expect(page.getByRole('img', { name: 'Original screenshot' })).toBeVisible()
}

// TC-SEC-012 at the screen: an over-long field is refused with a readable message and nothing is saved.
test('a title over 200 characters is refused and the saved note is unchanged', async ({ page }) => {
  await keepAgentGuide(page)

  await openEditor(page)
  await page.getByLabel('Title', { exact: true }).fill('x'.repeat(201))
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('alert')).toHaveText('Title can be at most 200 characters.')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Agent guide' })).toBeVisible()
})

test('a URL that is not http or https is refused and the saved note is unchanged', async ({ page }) => {
  await keepAgentGuide(page)

  await openEditor(page)
  await page.getByLabel('URLs', { exact: true }).fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  await page.reload()
  await expect(page.getByRole('link', { name: 'https://example.com/guide' })).toBeVisible()
})

test('Cancel leaves the note as it was', async ({ page }) => {
  await keepAgentGuide(page)

  await openEditor(page)
  await page.getByLabel('Text', { exact: true }).fill('Abandoned edit')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByText('Original body')).toBeVisible()
  await expect(page.getByText('Abandoned edit')).toHaveCount(0)
})

test('hostile text is shown as text, not run', async ({ page }) => {
  await keepAgentGuide(page)
  const hostile = '<img src=x onerror=alert(1)><script>window.pwned=1</script>'

  await openEditor(page)
  await page.getByLabel('Text', { exact: true }).fill(hostile)
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByText(hostile)).toBeVisible()
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false)
  await expect(page.locator('.note-text img')).toHaveCount(0)
})
