import { noteScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { storedCounts, upload } from './fixtures/upload'

// The tracer bullet of T-002 (the first half of E2E-001, before OCR exists in T-003): upload a
// screenshot, edit its draft, Keep it, and find the note again after a reload (R-001, R-003, R-005).
test('uploading, editing and keeping a screenshot makes a note that survives a reload', async ({ page }) => {
  // A CSP violation or a failed request would show up as a console error.
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()

  await page.getByLabel('Title', { exact: true }).fill('Agent guide')
  await page.getByLabel('Text', { exact: true }).fill('Edited body')
  await page.getByLabel('Tags', { exact: true }).fill('AI-Coding, demo')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expectKeptNote(page)
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })

  await page.reload()
  await expectKeptNote(page)

  // Postcondition of the test plan: one note, zero drafts. You lists just the kept note.
  await page.goto('/#/you')
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem')).toHaveCount(1)
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
  expect(errors).toEqual([])
})

async function expectKeptNote(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Agent guide' })).toBeVisible()
  await expect(page.getByRole('article').getByText('Edited body')).toBeVisible()
  await expect(page.getByText('ai-coding')).toBeVisible()
  const link = page.getByRole('link', { name: 'https://example.com/guide' })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  const image = page.getByRole('img', { name: 'Original screenshot' })
  await expect(image).toBeVisible()
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1400) // noteScreenshot's width
}

test('an empty title keeps the note as "Untitled"', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  // Claude's suggested title fills the field; the reviewer clears it.
  await page.getByLabel('Title', { exact: true }).fill('')

  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('heading', { name: 'Untitled' })).toBeVisible()
})

test('a title over 200 characters is refused and the draft stays', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))

  await page.getByLabel('Title', { exact: true }).fill('x'.repeat(201))
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('alert')).toHaveText('Title can be at most 200 characters.')
  await expect(page).toHaveURL(/#\/you$/)
  expect(await storedCounts(page)).toEqual({ drafts: 1, attachments: 1, notes: 0 })
})

test('a URL that is not http or https is refused and the draft stays', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))

  await page.getByLabel('URLs', { exact: true }).fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  expect((await storedCounts(page)).notes).toBe(0)
})
