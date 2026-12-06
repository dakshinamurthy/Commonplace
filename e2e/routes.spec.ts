import { expect, test } from './fixtures/test'

const NOT_FOUND = 'Note not found'

// E2E-017 / TC-SEC-015 (F-7 routes, M-11): a crafted or malformed note address shows "Note not
// found" without reading the database for it and without repeating it on the page.
test.describe('E2E-017 crafted note routes', () => {
  // Records every single-note read the app asks the store for, to prove a crafted id never reaches it.
  let noteReads: string[]
  test.beforeEach(async ({ page }) => {
    noteReads = []
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (/^\/api\/store\/notes\/(?!(?:count|pdf-text)$)[^/]+/.test(path)) noteReads.push(path)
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
    expect(noteReads).toEqual([])
  })

  test('a number is not found', async ({ page }) => {
    await page.goto('/#/notes/123')

    await expect(page.getByText(NOT_FOUND)).toBeVisible()
    await expect(page.locator('body')).not.toContainText('123')
    expect(noteReads).toEqual([])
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

    await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

    await expect(page).toHaveURL(/#\/you$/)
    await expect(page.getByText(NOT_FOUND)).toHaveCount(0)
  })
})
