import { expect, test } from '@playwright/test'

const NOT_FOUND = 'Note not found'

// E2E-017 / TC-SEC-015 (F-7 routes, M-11): a crafted or malformed note address shows "Note not
// found" without reading the database for it and without repeating it on the page.
test.describe('E2E-017 crafted note routes', () => {
  test.beforeEach(async ({ page }) => {
    // Records every single-record read the app makes, to prove the crafted id never reaches storage.
    await page.addInitScript(() => {
      const reads: unknown[] = []
      Object.defineProperty(window, '__storeReads', { value: reads })
      for (const method of ['get', 'getAll', 'openCursor', 'index'] as const) {
        const original = IDBObjectStore.prototype[method] as (...args: unknown[]) => unknown
        Object.defineProperty(IDBObjectStore.prototype, method, {
          value: function (this: IDBObjectStore, ...args: unknown[]) {
            if (args.length > 0) reads.push(args[0])
            return original.apply(this, args)
          },
        })
      }
    })
  })

  test('a script tag in the address is not found, not shown, not run, not looked up', async ({ page }) => {
    const dialogs: string[] = []
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message())
      void dialog.dismiss()
    })

    await page.goto('/#/notes/%3Cscript%3Ealert(1)%3C%2Fscript%3E')

    await expect(page.getByText(NOT_FOUND)).toBeVisible()
    const text = await page.locator('body').innerText()
    expect(text).not.toContain('<script>')
    expect(text).not.toContain('alert(1)')
    expect(dialogs).toEqual([])
    expect(await page.evaluate(() => (window as unknown as { __storeReads: unknown[] }).__storeReads)).toEqual([])
  })

  test('a number is not found', async ({ page }) => {
    await page.goto('/#/notes/123')

    await expect(page.getByText(NOT_FOUND)).toBeVisible()
    await expect(page.locator('body')).not.toContainText('123')
    expect(await page.evaluate(() => (window as unknown as { __storeReads: unknown[] }).__storeReads)).toEqual([])
  })

  test('a well-formed id that is not stored is not found, and the page does not repeat it', async ({ page }) => {
    const id = '123e4567-e89b-42d3-a456-426614174000'
    await page.goto(`/#/notes/${id}`)

    await expect(page.getByText(NOT_FOUND)).toBeVisible()
    await expect(page.locator('body')).not.toContainText(id)
  })

  test('the tabs still work from the not-found screen', async ({ page }) => {
    await page.goto('/#/notes/not-a-uuid')
    await expect(page.getByText(NOT_FOUND)).toBeVisible()

    await page.getByRole('navigation').getByRole('link', { name: 'Notes' }).click()

    await expect(page).toHaveURL(/#\/notes$/)
    await expect(page.getByText(NOT_FOUND)).toHaveCount(0)
  })
})
