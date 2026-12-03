import { expect, test } from '@playwright/test'

// The app has its own icon (2026-12-03): a vault door whose dial is a clock, with a spark at the
// centre. It is a file next to the page; a data: URL would break E2E-018's no-data:-links rule.
test('E2E-ICON-001 the page has the Commonplace icon, and it loads', async ({ page }) => {
  await page.goto('/#/inbox')
  const href = await page.locator('link[rel="icon"]').getAttribute('href')
  expect(href).toBe('./commonplace-icon.svg')
  const loaded = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = new URL(src, location.href).href
    await image.decode()
    return image.naturalWidth > 0
  }, href ?? '')
  expect(loaded).toBe(true)
})
