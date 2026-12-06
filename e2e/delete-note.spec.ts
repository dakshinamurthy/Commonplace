import { noteScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { upload } from './fixtures/upload'

// A kept note with two URLs and the tag ai-coding (so two such notes are suggested as related), made through the UI (upload, then Keep).
async function keepNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Text', { exact: true }).fill('Body about agents')
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide\nhttps://example.com/talk')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

const urls = (page: Page) => page.getByRole('list', { name: 'URLs', exact: true }).getByRole('listitem')

test('removing one URL from a note keeps the others, and the change survives a reload', async ({ page }) => {
  await keepNote(page, 'Agent guide')

  await page.getByRole('button', { name: 'Delete link https://example.com/talk' }).click()

  await expect(urls(page)).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'https://example.com/guide' })).toBeVisible()
  await page.reload()
  await expect(urls(page)).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'https://example.com/talk' })).toHaveCount(0)
})

test('Delete note asks first, and Cancel keeps the note', async ({ page }) => {
  await keepNote(page, 'Agent guide')

  await page.getByRole('button', { name: 'Delete note', exact: true }).click()
  const confirm = page.getByRole('group', { name: 'Confirm delete note' })
  await expect(confirm).toContainText('cannot be undone')
  await confirm.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByRole('heading', { name: 'Agent guide', exact: true })).toBeVisible()
})

test('a deleted note leaves the list, search and its backlinks, and stays gone after a reload', async ({ page }) => {
  await keepNote(page, 'Agent guide')
  await keepNote(page, 'Prompt patterns')
  await page.getByRole('region', { name: 'Related' }).getByRole('button', { name: 'Add link to Agent guide' }).click()

  await page.getByRole('button', { name: 'Delete note', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, delete note' }).click()

  await expect(page).toHaveURL(/#\/you$/)
  const list = page.getByRole('list', { name: 'You' })
  await expect(list.getByRole('link')).toHaveCount(1)
  await page.getByRole('searchbox').fill('patterns')
  await expect(page.getByText('No notes match')).toBeVisible()
  await page.reload()
  await list.getByRole('link', { name: 'Agent guide', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Links and backlinks' })).not.toContainText('Prompt patterns')
})

test('web addresses in a note text are links; a split address is one link and a home page stays text', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill('Colab launcher')
  await page.getByLabel('Text', { exact: true }).fill('Launcher: https://github.com/\nalesha-pro/tools and https://x.com')
  await page.getByRole('button', { name: 'Keep' }).click()

  const text = page.locator('.note-text')
  const link = text.getByRole('link')
  await expect(link).toHaveCount(1)
  await expect(link).toHaveAttribute('href', 'https://github.com/alesha-pro/tools')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(text).toContainText('and https://x.com')
})

test('a detected URL can be removed from the draft before Keep, and the note never gets it', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill('Draft links')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide\nhttps://example.com/wrong')

  await page.getByRole('list', { name: 'Links' }).getByRole('button', { name: 'Delete link https://example.com/wrong' }).click()

  await expect(page.getByLabel('URLs', { exact: true })).toHaveValue('https://example.com/guide')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('list', { name: 'URLs', exact: true }).getByRole('listitem')).toHaveCount(1)
})
