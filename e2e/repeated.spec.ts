import { expect, test } from '@playwright/test'
import { storedCounts, upload } from './fixtures/upload'
import { guideAgent } from './fixtures/textImage'

// The real bundled OCR worker reads the image, so the first read in a page takes a few seconds.
const OCR_WAIT = { timeout: 60_000 }
test.describe.configure({ timeout: 120_000 })

// E2E-006 / TC-006 (R-009): a second upload of the same screenshot points to the kept note, the
// link opens it, and the draft is still waiting in the Inbox.
test('E2E-006 a draft that repeats a kept note shows a link to it, and Keep still works', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  await expect(page.getByText('You may already have this')).toHaveCount(0)
  await page.getByLabel('Title', { exact: true }).fill('Agent guide')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  const keptUrl = page.url()

  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)

  const hint = page.getByText(/You may already have this/)
  await expect(hint).toContainText('You may already have this: Agent guide')
  await hint.getByRole('link', { name: 'Agent guide' }).click()
  await expect(page).toHaveURL(keptUrl)
  expect(await storedCounts(page)).toEqual({ drafts: 1, attachments: 2, notes: 1 })

  // The Inbox is a grid of cards (R-013): the waiting draft is opened from its card.
  await page.goto('/#/inbox')
  await page.getByRole('list', { name: 'Drafts' }).getByRole('button').click()
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 2, notes: 2 })
})

// R-009, rendering rule: a note title is text in the hint, never markup.
test('a hostile note title is shown as text in the hint', async ({ page }) => {
  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  await page.getByLabel('Title', { exact: true }).fill('<script>alert(1)</script>')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)

  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  const hint = page.getByText(/You may already have this/)
  await expect(hint).toContainText('<script>alert(1)</script>')
  await expect(hint.locator('script')).toHaveCount(0)
  await expect(hint.getByRole('link')).toHaveAttribute('href', /^#\/notes\/[0-9a-f-]{36}$/)
})
