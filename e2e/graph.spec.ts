import { noteScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { upload } from './fixtures/upload'

// Each note is uploaded, read by OCR and classified before its Title can be filled (image
// classification, D-4), and these tests make two; under a full parallel run that outlasts 30 s.
test.describe.configure({ timeout: 90_000 })

// Pre-condition of E2E-015 (E2E-003 steps 1-2): two notes made through the UI, then linked.
async function keepNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Text', { exact: true }).fill(`${title} body`)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

async function linkAToB(page: Page): Promise<void> {
  await page.getByRole('link', { name: /^You/ }).click()
  await page.getByRole('list', { name: 'You' }).getByRole('link', { name: 'Note A', exact: true }).click()
  await page.getByRole('region', { name: 'Related' }).getByRole('button', { name: 'Add link' }).click()
  await expect(page.getByRole('region', { name: 'Links and backlinks' }).getByText('Note B')).toBeVisible()
}

const nodeList = (page: Page) => page.getByRole('list', { name: 'Notes in the graph' })

async function twoLinkedNotes(page: Page): Promise<void> {
  await keepNote(page, 'Note A')
  await keepNote(page, 'Note B')
  await linkAToB(page)
}

// E2E-015 / TC-015 (R-008): the Graph draws the link, and a node opens its note. The Graph tab is
// hidden in this version, so these open #/graph directly.
test('the Graph shows the linked notes and a node opens its note', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await twoLinkedNotes(page)

  await page.goto('/#/graph')

  await expect(page).toHaveURL(/#\/graph$/)
  await expect(page.getByRole('img', { name: /Graph of 2 notes and 1 link/ })).toBeVisible()
  await expect(page.locator('canvas').first()).toBeAttached()
  await expect(page.getByText('2 notes, 1 link')).toBeVisible()
  await expect(nodeList(page).getByRole('button', { name: /Note A.*1 link/ })).toBeVisible()

  await nodeList(page).getByRole('button', { name: /Note B/ }).click()

  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Note B' })).toBeVisible()
  expect(errors).toEqual([])
})

test('removing a link removes its edge from the Graph', async ({ page }) => {
  await twoLinkedNotes(page)
  await page.getByRole('region', { name: 'Links and backlinks' }).getByRole('button', { name: 'Remove link' }).click()
  await expect(page.getByRole('region', { name: 'Links and backlinks' })).not.toContainText('Note B')

  await page.goto('/#/graph')

  await expect(page.getByText('2 notes, 0 links')).toBeVisible()
  await expect(nodeList(page).getByRole('button', { name: /Note A.*0 links/ })).toBeVisible()
})

test('a hostile title is shown as text in the list and never becomes markup', async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)>'
  await keepNote(page, hostile)

  await page.goto('/#/graph')

  await expect(nodeList(page).getByRole('button', { name: hostile })).toBeVisible()
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
})

test('the Graph is empty with no notes', async ({ page }) => {
  await page.goto('/#/graph')
  await expect(page.getByText('No notes yet — upload a screenshot')).toBeVisible()
})

// The canvas itself, not only the list: a lone note is drawn at the centre, and a click there opens it.
test('clicking a node on the canvas opens its note', async ({ page }) => {
  await keepNote(page, 'Only note')
  await page.goto('/#/graph')
  const canvas = page.getByRole('img', { name: /Graph of 1 note and 0 links/ })
  await expect(canvas.locator('canvas').first()).toBeAttached()

  await canvas.click()

  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Only note' })).toBeVisible()
})
