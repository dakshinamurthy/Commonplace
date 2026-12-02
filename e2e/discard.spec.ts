import { expect, test } from '@playwright/test'
import { blankScreenshot, EMPTY_MESSAGE, storedCounts, upload } from './fixtures/upload'

// E2E-007 / TC-007: Discard removes the draft and its image, and the removal survives a reload (R-003).
test('E2E-007 discarding a draft removes it and its image for good', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  expect(await storedCounts(page)).toMatchObject({ drafts: 1, attachments: 1 })

  await page.getByRole('button', { name: 'Discard' }).click()
  // Wait for the discard to reach IndexedDB before reloading; reloading mid-write made this test flaky.
  await expect.poll(() => storedCounts(page)).toMatchObject({ drafts: 0, attachments: 0 })
  await page.reload()

  await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
})
