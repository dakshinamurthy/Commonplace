import { expect, type Page, test } from './fixtures/test'
import { guideAgent, noteScreenshot } from './fixtures/textImage'
import { upload } from './fixtures/upload'

// The real bundled OCR worker reads the image, so the first read in a page takes a few seconds.
const OCR_WAIT = { timeout: 60_000 }
test.describe.configure({ timeout: 90_000 })

type Typed = { title: string; text?: string; tags?: string; urls?: string }

// Uploads a blank screenshot, types the note's fields and Keeps it (the way a user makes a note).
async function keepTyped(page: Page, note: Typed): Promise<void> {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill(note.title)
  await page.getByLabel('Text', { exact: true }).fill(note.text ?? '')
  await page.getByLabel('Tags', { exact: true }).fill(note.tags ?? '')
  await page.getByLabel('URLs', { exact: true }).fill(note.urls ?? '')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: note.title })).toBeVisible()
}

function results(page: Page) {
  return page.getByRole('list', { name: 'You', exact: true })
}

// E2E-001 / TC-001 (R-001, R-002, R-003, R-005, R-006): upload, OCR, Keep, reload, search, open.
test('E2E-001 a kept screenshot is found by search after a reload and opens with its image', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/#/you')
  await upload(page, await guideAgent(page))
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  const draftLink = page.getByRole('link', { name: 'https://example.com/guide' })
  await expect(draftLink).toHaveAttribute('target', '_blank')
  await expect(draftLink).toHaveAttribute('rel', 'noopener noreferrer')
  await page.getByLabel('Title', { exact: true }).fill('Agent guide')
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)

  await page.reload()
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()
  await page.getByRole('searchbox').fill('AGENT')

  const found = results(page).getByRole('link', { name: 'Agent guide' })
  await expect(found).toBeVisible()
  await found.click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  const image = page.getByRole('img', { name: 'Original screenshot' })
  await expect(image).toBeVisible()
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

// TC-023 at the screen: title, text, tag and URL are searched, whatever the case.
test('search finds a note by its title, text, tag and link', async ({ page }) => {
  await keepTyped(page, { title: 'Reading list', text: 'a talk about every agent', tags: 'books' })
  await keepTyped(page, { title: 'Misc', tags: 'agents' })
  await keepTyped(page, { title: 'Links', urls: 'https://example.com/agent' })
  await keepTyped(page, { title: 'Groceries', text: 'milk and eggs' })

  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()
  await page.getByRole('searchbox').fill('aGeNt')

  await expect(results(page).getByRole('listitem')).toHaveCount(3)
  for (const title of ['Reading list', 'Misc', 'Links']) {
    await expect(results(page).getByRole('link', { name: title })).toBeVisible()
  }
  await expect(results(page).getByRole('link', { name: 'Groceries' })).toHaveCount(0)
})

test('the matching part of a title is marked, and clearing the search lists every note again', async ({ page }) => {
  await keepTyped(page, { title: 'Agent guide' })
  await keepTyped(page, { title: 'Groceries' })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

  await page.getByRole('searchbox').fill('agent')
  await expect(results(page).locator('mark')).toHaveText('Agent')
  await expect(results(page).getByRole('listitem')).toHaveCount(1)

  await page.getByRole('searchbox').fill('')
  await expect(results(page).getByRole('listitem')).toHaveCount(2)
  await expect(results(page).locator('mark')).toHaveCount(0)
})

test('a search with no matches says "No notes match", not the first-use message', async ({ page }) => {
  await keepTyped(page, { title: 'Agent guide' })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

  await page.getByRole('searchbox').fill('zebra')

  await expect(page.getByText('No notes match')).toBeVisible()
  await expect(page.getByRole('button', { name: 'All (0)' })).toHaveCount(0)
})

test('the Notes tab says "No notes yet" only while there are no notes', async ({ page }) => {
  await page.goto('/#/you')
  await expect(page.getByRole('button', { name: 'All (0)' })).toBeVisible()

  await keepTyped(page, { title: 'Agent guide' })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

  await expect(page.getByRole('button', { name: 'All (0)' })).toHaveCount(0)
  await expect(results(page).getByRole('link', { name: 'Agent guide' })).toBeVisible()
})

test('choosing a result opens the note beside the search, which keeps its query', async ({ page }) => {
  await keepTyped(page, { title: 'Agent guide', text: 'Original body' })
  await keepTyped(page, { title: 'Groceries', text: 'milk' })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()
  await page.getByRole('searchbox').fill('agent')

  await results(page).getByRole('link', { name: 'Agent guide' }).click()

  await expect(page.getByRole('heading', { name: 'Agent guide' })).toBeVisible()
  await expect(page.getByRole('article').getByText('Original body')).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveValue('agent')
  await expect(results(page).getByRole('link', { name: 'Agent guide' })).toHaveAttribute('aria-current', 'page')
})

// D-5: the index is updated on save, so an edit is found by its new words and not its old ones.
test('an edited note is found by its new words and no longer by its old ones', async ({ page }) => {
  await keepTyped(page, { title: 'Agent guide', text: 'Original body' })
  await page.getByRole('button', { name: 'Edit title' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Prompt cookbook')
  await page.getByLabel('Title', { exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Prompt cookbook' })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

  await page.getByRole('searchbox').fill('cookbook')
  await expect(results(page).getByRole('link', { name: 'Prompt cookbook' })).toBeVisible()
  await page.getByRole('searchbox').fill('agent')
  await expect(page.getByText('No notes match')).toBeVisible()
})

test('a note kept after the Notes tab was first opened is found too', async ({ page }) => {
  await page.goto('/#/you')
  await expect(page.getByRole('button', { name: 'All (0)' })).toBeVisible()

  await keepTyped(page, { title: 'Late arrival' })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()
  await page.getByRole('searchbox').fill('arrival')

  await expect(results(page).getByRole('link', { name: 'Late arrival' })).toBeVisible()
})

test('hostile text in a title is shown as text in the results, not run', async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)> agent'
  await keepTyped(page, { title: hostile })
  await page.getByRole('navigation').getByRole('link', { name: /^You/ }).click()

  await page.getByRole('searchbox').fill('agent')

  await expect(results(page)).toContainText(hostile)
  await expect(results(page).locator('img')).toHaveCount(0)
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false)
})
