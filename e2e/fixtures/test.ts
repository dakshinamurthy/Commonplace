import { test as base } from '@playwright/test'

export * from '@playwright/test'

// Every test starts on an empty DuckDB store, the way each used to start on an empty browser
// database. The tests share one store, so playwright.config.ts runs them one at a time.
export const test = base.extend({
  page: async ({ page }, use) => {
    const response = await page.request.post('/api/store/delete-all', { data: {} })
    if (!response.ok()) throw new Error(`Could not empty the store: ${response.status()}`)
    await use(page)
  },
})
