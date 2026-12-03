import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, EMPTY_MESSAGE, storedCounts, upload } from './fixtures/upload'

async function keepNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
}

// Keeps a connection to the app's database that ignores `versionchange`, the way a tab running old
// code would, so the delete is blocked. Returns the notes it can still read through it.
async function holdDatabaseOpen(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('commonplace')
        request.onsuccess = () => {
          Object.defineProperty(window, '__held', { value: request.result })
          resolve()
        }
        request.onerror = () => reject(new Error('could not open the database'))
      }),
  )
}

function notesStillReadable(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const held = (window as unknown as { __held: IDBDatabase }).__held
        const request = held.transaction('notes').objectStore('notes').count()
        request.onsuccess = () => resolve(request.result)
      }),
  )
}

// Remembers that the app deleted the database, because the reload that follows opens a new, empty one.
async function recordDeletedDatabases(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = IDBFactory.prototype.deleteDatabase
    IDBFactory.prototype.deleteDatabase = function (this: IDBFactory, name: string) {
      const request = original.call(this, name)
      request.addEventListener('success', () => sessionStorage.setItem('deleted', name))
      return request
    }
  })
}

// E2E-016 / TC-SEC-011 (F-11, M-11, D-24): Delete all data empties everything, and a blocked delete
// keeps the data and says why.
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

  test('another tab holding the data blocks it; closing that tab lets Delete all empty the app', async ({ page, context }) => {
    await recordDeletedDatabases(page)
    await keepNote(page, 'Note A')
    await page.getByRole('link', { name: 'Inbox' }).click()
    await upload(page, blankScreenshot()) // a draft as well, so drafts are covered too
    await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
    const other = await context.newPage()
    await other.goto('/#/inbox')
    await holdDatabaseOpen(other)

    await openSettings(page)
    await page.getByRole('button', { name: 'Delete all data' }).click()
    await page.getByRole('button', { name: 'Yes, delete everything' }).click()

    await expect(page.getByRole('alert')).toContainText('Close other Commonplace tabs')
    expect(await notesStillReadable(other)).toBe(1)

    await other.close()
    await page.getByRole('button', { name: 'Delete all data' }).click()
    // The app sets #/inbox and then reloads, so wait for the reload before reading the page (as E2E-016).
    const reloaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Yes, delete everything' }).click()
    await reloaded

    await expect(page).toHaveURL(/#\/inbox$/)
    await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('deleted'))).toBe('commonplace')
    expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
  })

  test('another tab of the app does not block it and finds the app empty afterwards', async ({ page, context }) => {
    await keepNote(page, 'Note A')
    const other = await context.newPage()
    await other.goto('/#/notes')
    await expect(other.getByRole('list', { name: 'Notes' })).toBeVisible()

    await openSettings(page)
    await page.getByRole('button', { name: 'Delete all data' }).click()
    await page.getByRole('button', { name: 'Yes, delete everything' }).click()

    await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
    await other.reload()
    await expect(other.getByText(EMPTY_MESSAGE)).toBeVisible()
  })
})
