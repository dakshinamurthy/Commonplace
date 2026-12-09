import { expect, test } from './fixtures/test'


// E2E-014 / TC-014: first-use empty states and the privacy notice (R-005, D-24).
test.describe('E2E-014 first-use empty states', () => {
  test('opening / redirects to You with its empty state and the notice', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveURL(/#\/you$/)
    await expect(page.getByRole('button', { name: 'All (0)' })).toBeVisible()
    const notice = page.getByRole('note')
    await expect(notice).toContainText('Your notes, screenshots and tags stay on this computer')
    await expect(notice).toContainText('anyone who can open that file can read your notes')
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

      // You's empty state is its All (0) row; Graph still says it in words.
      const empty = route === '#/graph' ? page.getByText('No notes yet — upload a screenshot') : page.getByRole('button', { name: 'All (0)' })
      await expect(empty).toBeVisible()
      expect(errors).toEqual([])
    })
  }

  test('the six tabs navigate between the screens, and Graph is hidden in this version', async ({ page }) => {
    await page.goto('/')
    const nav = page.getByRole('navigation')

    await expect(nav.getByRole('link')).toHaveText([/^You/, 'Discover', 'Recipes', 'Repos', 'Ask & Learn', 'Library'])
    await nav.getByRole('link', { name: 'Discover' }).click()
    await expect(page).toHaveURL(/#\/discover$/)
    await nav.getByRole('link', { name: 'Recipes' }).click()
    await expect(page).toHaveURL(/#\/recipes$/)
    await nav.getByRole('link', { name: 'Repos' }).click()
    await expect(page).toHaveURL(/#\/repos$/)
    await nav.getByRole('link', { name: 'Ask & Learn' }).click()
    await expect(page).toHaveURL(/#\/ask$/)
    await nav.getByRole('link', { name: 'Library' }).click()
    await expect(page).toHaveURL(/#\/library$/)
    await nav.getByRole('link', { name: /^You/ }).click()
    await expect(page).toHaveURL(/#\/you$/)
  })

  // A bad note address is "Note not found" instead (E2E-017, routes.spec.ts).
  test('an unknown route falls back to You', async ({ page }) => {
    await page.goto('/#/nowhere')
    await expect(page).toHaveURL(/#\/you$/)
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
  await expect(page.getByRole('button', { name: 'All (0)' })).toHaveCount(0)
})

// A failed move from the browser is never silent: the user sees why instead of an empty list.
test('a failed import says so instead of opening an empty app', async ({ page }) => {
  await page.route('**/api/store/import', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: { imported: false } }) : route.fulfill({ status: 500, json: { error: 'The store could not do that.' } }),
  )
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your notes could not be moved' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveText('The notes kept in this browser could not be moved to the store.')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})
