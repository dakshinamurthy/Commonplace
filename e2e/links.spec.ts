import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, upload } from './fixtures/upload'

// Pre-condition of E2E-003: a note made through the UI (upload, then Keep), left open.
async function keepNote(page: Page, title: string, text: string, tags = 'ai-coding'): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Text', { exact: true }).fill(text)
  await page.getByLabel('Tags', { exact: true }).fill(tags)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

async function open(page: Page, title: string): Promise<void> {
  await page.getByRole('list', { name: 'Notes' }).getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

const related = (page: Page) => page.getByRole('region', { name: 'Related' })
const linked = (page: Page) => page.getByRole('region', { name: 'Links and backlinks' })

// E2E-003 / TC-003 (R-007, R-008): suggestion, link, backlink, and removal clears both.
test('a related note is linked, shows a backlink, and removing the link clears both', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await keepNote(page, 'Note A', 'First body')
  await keepNote(page, 'Note B', 'Second body')

  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await open(page, 'Note A')
  await expect(related(page)).toContainText('Note B')
  await expect(related(page)).toContainText('Shared tag: ai-coding')

  await related(page).getByRole('button', { name: 'Add link' }).click()
  await expect(related(page)).not.toContainText('Note B')
  await expect(linked(page).getByText('Note B')).toBeVisible()

  await open(page, 'Note B')
  await expect(linked(page)).toContainText('linked from Note A')
  await expect(related(page)).not.toContainText('Note A')

  await open(page, 'Note A')
  await linked(page).getByRole('button', { name: 'Remove link' }).click()
  await expect(linked(page)).not.toContainText('Note B')

  await open(page, 'Note B')
  await expect(linked(page)).not.toContainText('Note A')
  await expect(related(page)).toContainText('Note A')
  expect(errors).toEqual([])
})

test('a link is still there after a reload', async ({ page }) => {
  await keepNote(page, 'Note A', 'First body')
  await keepNote(page, 'Note B', 'Second body')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await open(page, 'Note A')
  await related(page).getByRole('button', { name: 'Add link' }).click()
  await expect(linked(page).getByText('Note B')).toBeVisible()

  await page.reload()

  await expect(linked(page).getByText('Note B')).toBeVisible()
})

test('Dismiss hides a suggestion for this view only', async ({ page }) => {
  await keepNote(page, 'Note A', 'First body')
  await keepNote(page, 'Note B', 'Second body')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await open(page, 'Note A')
  await expect(related(page)).toContainText('Note B')

  await related(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(related(page)).not.toContainText('Note B')
  await expect(linked(page)).not.toContainText('Note B')

  await open(page, 'Note B')
  await open(page, 'Note A')
  await expect(related(page)).toContainText('Note B')
})

test('notes with nothing in common suggest nothing, and shared words are named', async ({ page }) => {
  await keepNote(page, 'Alpha', 'Zebra planning agents', 'one')
  await keepNote(page, 'Beta', 'Cooking pasta tonight', 'two')
  await keepNote(page, 'Gamma', 'agents and planning with a zebra', 'three')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await open(page, 'Alpha')

  await expect(related(page)).toContainText('Gamma')
  await expect(related(page)).toContainText('Shared words: agents, planning, zebra')
  await expect(related(page)).not.toContainText('Beta')
})

test('hostile titles in suggestions and links are shown as text', async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)>'
  await keepNote(page, 'Note A', 'First body')
  await keepNote(page, hostile, 'Second body')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await open(page, 'Note A')

  await expect(related(page).getByText(hostile)).toBeVisible()
  await related(page).getByRole('button', { name: 'Add link' }).click()
  await expect(linked(page).getByText(hostile)).toBeVisible()
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
})
