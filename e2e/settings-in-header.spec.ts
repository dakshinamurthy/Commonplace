import { expect, type Page, test } from '@playwright/test'

// Settings sits at the right of the title row, beside +, on every screen (2026-12-03 request).
async function expectSettingsTopRight(page: Page): Promise<void> {
  const header = page.getByRole('banner')
  const gear = header.getByRole('button', { name: 'Settings' })
  const newButton = header.getByRole('button', { name: 'New', exact: true })
  const title = header.getByRole('heading', { name: 'Commonplace' })
  const [g, n, t] = await Promise.all([gear.boundingBox(), newButton.boundingBox(), title.boundingBox()])
  expect(g && n && t, 'gear, + and title are shown').toBeTruthy()
  if (!g || !n || !t) return
  expect(g.x, 'gear is right of +').toBeGreaterThan(n.x + n.width - 1)
  expect(Math.abs(g.y + g.height / 2 - (n.y + n.height / 2)), 'gear is on the + row').toBeLessThan(8)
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

// + and Settings are one kind of control: the same icon button, the same tooltip, a drop-down below.
test('E2E-SET-002 + and Settings are matching icon buttons, and + has no words', async ({ page }) => {
  await page.goto('/#/inbox')
  const header = page.getByRole('banner')
  const plus = header.getByRole('button', { name: 'New', exact: true })
  const gear = header.getByRole('button', { name: 'Settings' })
  const buttons = [plus, gear]
  for (const button of buttons) {
    await expect(button).toHaveText('')
    await expect(button.locator('svg')).toBeAttached()
    await expect(button).toHaveAttribute('title', /\S/)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  }
  const [a, b] = await Promise.all(buttons.map((button) => button.boundingBox()))
  expect(a?.height).toBe(b?.height)
  await plus.click()
  await expect(page.getByRole('menuitem', { name: /URL/ })).toBeVisible()
  await gear.click() // opening one closes the other
  await expect(page.getByRole('menuitem', { name: /URL/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible()
})

// The + menu's choices are icons too, each with a name and a tooltip (2026-12-03 request).
test('E2E-SET-003 Upload and URL in the + menu are icons with names and tooltips', async ({ page }) => {
  await page.goto('/#/inbox')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  for (const name of [/Upload/, /URL/]) {
    const item = page.getByRole('menuitem', { name })
    await expect(item).toHaveText('')
    await expect(item.locator('svg')).toBeAttached()
    await expect(item).toHaveAttribute('title', /\S/)
  }
})
