import { expect, test } from '@playwright/test'

const EMPTY_MESSAGE = 'No notes yet — upload a screenshot'

// E2E-014 / TC-014: first-use empty states and the privacy notice (R-005, D-24).
test.describe('E2E-014 first-use empty states', () => {
  test('opening / redirects to the Inbox with its empty state and the notice', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveURL(/#\/inbox$/)
    await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
    const notice = page.getByRole('note')
    await expect(notice).toContainText('Your notes, screenshots and tags stay in this browser')
    await expect(notice).toContainText('anyone using this browser profile can read your notes')
  })

  for (const route of ['#/notes', '#/graph']) {
    test(`${route} shows its empty state with no console errors`, async ({ page }) => {
      const errors: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('pageerror', (error) => errors.push(error.message))

      await page.goto('/')
      await page.goto(`/${route}`)

      await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
      expect(errors).toEqual([])
    })
  }

  test('the three tabs navigate between the screens, and Graph is hidden in this version', async ({ page }) => {
    await page.goto('/')
    const nav = page.getByRole('navigation')

    await expect(nav.getByRole('link')).toHaveText(['Inbox', 'Notes', 'Recipes'])
    await nav.getByRole('link', { name: 'Notes' }).click()
    await expect(page).toHaveURL(/#\/notes$/)
    await nav.getByRole('link', { name: 'Recipes' }).click()
    await expect(page).toHaveURL(/#\/recipes$/)
    await nav.getByRole('link', { name: 'Inbox' }).click()
    await expect(page).toHaveURL(/#\/inbox$/)
  })

  // A bad note address is "Note not found" instead (E2E-017, routes.spec.ts).
  test('an unknown route falls back to the Inbox', async ({ page }) => {
    await page.goto('/#/nowhere')
    await expect(page).toHaveURL(/#\/inbox$/)
  })

  test('a well-formed note id that does not exist says so', async ({ page }) => {
    await page.goto('/#/notes/123e4567-e89b-42d3-a456-426614174000')
    await expect(page.getByText('Note not found')).toBeVisible()
  })
})

// M-15: crypto.randomUUID() needs a secure context, so an insecure one gets a message instead.
test('an insecure context shows "Open over HTTPS or localhost" (M-15)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'isSecureContext', { value: false })
  })

  await page.goto('/')

  await expect(page.getByText('Open over HTTPS or localhost')).toBeVisible()
  await expect(page.getByText(EMPTY_MESSAGE)).toHaveCount(0)
})
