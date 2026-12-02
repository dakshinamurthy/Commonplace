import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, storedCounts, upload } from './fixtures/upload'

const MESSAGE = 'Browser storage is full — export and remove notes'

// What the test plan asks for: every IndexedDB `put` throws the browser's full-storage error once
// `window.__quota` is set, so the draft can be uploaded first and the Keep refused after.
async function failWritesWhenQuotaSet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if ((window as unknown as { __quota?: boolean }).__quota) throw new DOMException('full', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
}

async function setQuota(page: Page, full: boolean): Promise<void> {
  await page.evaluate((value) => ((window as unknown as { __quota: boolean }).__quota = value), full)
}

// E2E-012 / TC-012: a full browser must not cost the user their draft (R-005, D-23).
test('E2E-012 Keep with storage full shows the message and keeps the draft', async ({ page }) => {
  await failWritesWhenQuotaSet(page)
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  await setQuota(page, true)

  await page.getByLabel('Title', { exact: true }).fill('Kept')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('alert')).toContainText(MESSAGE)
  await expect(page.getByRole('alert').getByRole('button', { name: 'Export' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Review draft' })).toBeVisible()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Kept')
  expect(await storedCounts(page)).toEqual({ drafts: 1, attachments: 1, notes: 0 })
  await expect(page).toHaveURL(/#\/inbox$/)
})

test('after making room, the same draft can be kept', async ({ page }) => {
  await failWritesWhenQuotaSet(page)
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await setQuota(page, true)
  await page.getByLabel('Title', { exact: true }).fill('Kept')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('alert')).toContainText(MESSAGE)

  await setQuota(page, false)
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('heading', { name: 'Kept' })).toBeVisible()
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
})

test('an upload with storage full shows the message and stores nothing', async ({ page }) => {
  await failWritesWhenQuotaSet(page)
  await page.goto('/#/inbox')
  await setQuota(page, true)

  await upload(page, blankScreenshot())

  await expect(page.getByRole('alert')).toContainText(MESSAGE)
  await expect(page.getByRole('alert').getByRole('button', { name: 'Export' })).toBeVisible()
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
})

test('saving an edited note with storage full shows the message and keeps what was typed', async ({ page }) => {
  await failWritesWhenQuotaSet(page)
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill('Original')
  await page.getByRole('button', { name: 'Keep' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await setQuota(page, true)

  await page.getByLabel('Title', { exact: true }).fill('Changed')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('alert')).toContainText(MESSAGE)
  await expect(page.getByRole('alert').getByRole('button', { name: 'Export' })).toBeVisible()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Changed')
})

// T-010 (user, 2026-12-01): the way out of a full browser is to export, so the message offers it.
test('the Export button in the storage-full message downloads the zip', async ({ page }) => {
  await failWritesWhenQuotaSet(page)
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill('Kept already')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'Kept already' })).toBeVisible()
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await setQuota(page, true)
  await page.getByLabel('Title', { exact: true }).fill('Second')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('alert')).toContainText(MESSAGE)

  const download = page.waitForEvent('download')
  await page.getByRole('alert').getByRole('button', { name: 'Export' }).click()

  expect((await download).suggestedFilename()).toBe('commonplace-export.zip')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Second')
})
