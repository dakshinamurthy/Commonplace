import { noteScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { storedCounts, upload } from './fixtures/upload'

async function keepNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('link', { name: /^You/ }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
}

// E2E-016 / TC-SEC-011 (F-11, M-11, D-24): Delete all data empties everything. With the DuckDB
// store another tab can no longer block it, so the blocked case is gone.
test.describe('E2E-016 delete all data', () => {
  test('a single click only asks; Cancel keeps everything', async ({ page }) => {
    await keepNote(page, 'Note A')
    await openSettings(page)

    await page.getByRole('button', { name: 'Delete all data' }).click()

    await expect(page.getByRole('group', { name: 'Confirm delete all data' })).toBeVisible()
    expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('button', { name: 'Delete all data' })).toBeVisible()
    expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
  })

  test('another tab of the app does not block it and finds the app empty afterwards', async ({ page, context }) => {
    await keepNote(page, 'Note A')
    await page.getByRole('link', { name: /^You/ }).click()
    await upload(page, await noteScreenshot(page)) // a draft as well, so drafts are covered too
    await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
    const other = await context.newPage()
    await other.goto('/#/you')
    await expect(other.getByRole('list', { name: 'You' })).toBeVisible()

    await openSettings(page)
    await page.getByRole('button', { name: 'Delete all data' }).click()
    await page.getByRole('button', { name: 'Yes, delete everything' }).click()

    await expect(page.getByRole('button', { name: 'All (0)' })).toBeVisible()
    expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
    await other.reload()
    await expect(other.getByRole('button', { name: 'All (0)' })).toBeVisible()
  })
})
