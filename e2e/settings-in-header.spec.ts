import { expect, type Page, test } from '@playwright/test'

// Settings sits at the right of the title row, beside + New, on every screen (2026-12-03 request).
async function expectSettingsTopRight(page: Page): Promise<void> {
  const header = page.getByRole('banner')
  const gear = header.getByRole('button', { name: 'Settings' })
  const newButton = header.getByRole('button', { name: '+ New' })
  const title = header.getByRole('heading', { name: 'Commonplace' })
  const [g, n, t] = await Promise.all([gear.boundingBox(), newButton.boundingBox(), title.boundingBox()])
  expect(g && n && t, 'gear, + New and title are shown').toBeTruthy()
  if (!g || !n || !t) return
  expect(g.x, 'gear is right of + New').toBeGreaterThan(n.x + n.width - 1)
  expect(Math.abs(g.y + g.height / 2 - (n.y + n.height / 2)), 'gear is on the + New row').toBeLessThan(8)
  expect(g.x, 'gear is right of the title').toBeGreaterThan(t.x + t.width)
}

test('E2E-SET-001 Settings is at the top right on Inbox, Notes and a note, and opens there', async ({ page }) => {
  for (const hash of ['#/inbox', '#/notes', '#/notes/missing-id']) {
    await page.goto(`/${hash}`)
    await expectSettingsTopRight(page)
  }
  await page.goto('/#/inbox')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('region', { name: 'Settings' }).getByRole('button', { name: 'Delete all data' })).toBeVisible()
})
