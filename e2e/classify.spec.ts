import { expect, test } from './fixtures/test'
import { upload } from './fixtures/upload'
import { textScreenshot } from './fixtures/textImage'

// E2E-001 (R-001, R-002, R-010; DoD-1): after OCR the store classifies a screenshot's text with
// the stand-in `e2e/fixtures/fake-claude.mjs`, never the real CLI. It answers content, titled
// "About <first line>" and tagged "screenshot" and "Suggested" (lower-cased by the store).
// Step 1's dialog phases ("Reading text…", "Classifying…") arrive with T-006.
test('a content screenshot is classified, and its title and tags can be kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'news.png', ['Release notes', 'Version 2 is out']))

  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('screenshot, suggested')
  await expect(page.locator('.you-row', { hasText: /^About / }).getByText(/· Content/)).toBeVisible()

  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: /^About / })).toBeVisible()
})

// Step 3 (D-20): what the reviewer typed stays when the answer arrives later.
test('tags typed before the answer arrives are kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'plan.png', ['Weekly plan']))
  await page.getByLabel('Tags').fill('mine')
  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('mine')
})
