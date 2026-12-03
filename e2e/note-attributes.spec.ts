import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, upload } from './fixtures/upload'

async function keepScreenshotNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

// E2E-001 (R-001): the saved screenshot is a thumbnail; clicking it shows the full image.
test('E2E-001 a saved screenshot is a thumbnail that opens full size, and a link note has none', async ({ page }) => {
  await keepScreenshotNote(page, 'Thumbnail note')

  const thumb = page.getByRole('button', { name: 'Open the original screenshot' })
  const box = await thumb.boundingBox()
  expect(box?.width).toBeLessThanOrEqual(112)
  await thumb.click()
  const dialog = page.getByRole('dialog', { name: 'Original screenshot' })
  await expect(dialog.getByRole('img', { name: 'Original screenshot' })).toBeVisible()
  expect((await dialog.getByRole('img').boundingBox())?.width).toBeGreaterThan(112)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await page.route('**/api/page-meta?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: 'A link', summary: '' }) }))
  await page.getByRole('button', { name: '+ New' }).click()
  await page.getByRole('menuitem', { name: /URL/ }).click()
  await page.getByLabel('Link', { exact: true }).fill('https://example.com/post')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('A link')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'A link', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open the original screenshot' })).toHaveCount(0)
})
