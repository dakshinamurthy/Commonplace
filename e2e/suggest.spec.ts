import { expect, test } from './fixtures/test'
import { upload } from './fixtures/upload'
import { textScreenshot } from './fixtures/textImage'

// After OCR, Claude suggests a screenshot's title and tags from its text (2026-12-04 request).
// The store runs the stand-in `e2e/fixtures/fake-claude.mjs`, never the real CLI: it titles the
// text "About <first line>" and tags it "screenshot" and "Suggested" (lower-cased by the store).
test('an uploaded screenshot gets a title and tags from Claude, which the reviewer can keep', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'release.png', ['Release notes']))

  await expect(page.getByLabel('Title')).toHaveValue(/^About /, { timeout: 30_000 })
  await expect(page.getByLabel('Tags')).toHaveValue('screenshot, suggested')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: /^About / })).toBeVisible()
})

test('what the reviewer typed is kept when the suggestion arrives later', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'mine.png', ['Weekly plan']))
  await page.getByLabel('Tags').fill('mine')
  await expect(page.getByLabel('Title')).toHaveValue(/^About /, { timeout: 30_000 })
  await expect(page.getByLabel('Tags')).toHaveValue('mine')
})
