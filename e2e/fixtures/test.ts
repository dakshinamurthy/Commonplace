import { test as base } from '@playwright/test'

export * from '@playwright/test'

// Every test starts on an empty DuckDB store, the way each used to start on an empty browser
// database. The tests share one store, so playwright.config.ts runs them one at a time.
export const test = base.extend({
  page: async ({ page }, use) => {
    // page.request is not the page, so it sends the same-origin header the app's own fetches carry (D-36).
    const response = await page.request.post('/api/store/delete-all', { data: {}, headers: { 'sec-fetch-site': 'same-origin' } })
    if (!response.ok()) throw new Error(`Could not empty the store: ${response.status()}`)
    // E2E_STORE_DELAY=<ms> slows every store answer, the way a loaded CI runner does. It found a lost
    // edit and two tests that raced the store; run it after changing anything that saves.
    const delay = Number(process.env.E2E_STORE_DELAY ?? 0)
    if (delay) await page.route('**/api/store/**', (route) => new Promise((resolve) => setTimeout(() => resolve(route.fallback()), delay)))
    await use(page)
  },
})
