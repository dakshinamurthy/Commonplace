import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import JSZip from 'jszip'
import { guideAgent } from './fixtures/textImage'
import { blankScreenshot, upload } from './fixtures/upload'

const OCR_WAIT = { timeout: 60_000 }
test.describe.configure({ timeout: 90_000 })

async function keepBlank(page: Page, title: string): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

// Note A is made from `guide-agent.png`, so it has OCR text and a web address for `source`.
async function keepGuide(page: Page, title: string): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, await guideAgent(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/Agent guide/, OCR_WAIT)
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

async function linkAtoB(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await page.getByRole('list', { name: 'Notes' }).getByRole('link', { name: 'Note A', exact: true }).click()
  const related = page.getByRole('region', { name: 'Related' })
  await related.getByRole('button', { name: 'Add link' }).click()
  await expect(page.getByRole('region', { name: 'Links and backlinks' }).getByText('Note B')).toBeVisible()
}

// E2E-004 / TC-004 (R-010, UF-005): the zip has the agreed structure with standard relative links.
test('E2E-004 Export downloads commonplace-export.zip with notes, relative links and attachments', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await keepGuide(page, 'Note A')
  await keepBlank(page, 'Note B')
  await linkAtoB(page)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  const file = await download

  expect(file.suggestedFilename()).toBe('commonplace-export.zip')
  const zip = await JSZip.loadAsync(await readFile(await file.path()))
  const paths = Object.keys(zip.files).sort()
  expect(paths).toHaveLength(4)
  expect(paths.slice(0, 2)).toEqual([expect.stringMatching(/^attachments\/[0-9a-f-]{36}\.png$/), expect.stringMatching(/^attachments\/[0-9a-f-]{36}\.png$/)])
  expect(paths.slice(2)).toEqual(['note-a.md', 'note-b.md'])
  const noteA = await zip.file('note-a.md')!.async('string')
  expect(noteA).toMatch(/^---\ntitle: "Note A"\ntags: \["ai-coding"\]\ncaptured: "[^"]+"\nsource: "https:\/\/example.com\/guide"\n---\n/)
  expect(noteA).toContain('[Note B](note-b.md)')
  expect(noteA).toMatch(/!\[\]\(attachments\/[0-9a-f-]{36}\.png\)/)
  expect(noteA).not.toContain('[[')
  await expect(page.getByRole('heading', { name: 'Note A' })).toBeVisible()
  expect(errors).toEqual([])
})

test('Export with no notes says so and downloads nothing', async ({ page }) => {
  await page.goto('/#/notes')

  await page.getByRole('button', { name: 'Export' }).click()

  await expect(page.getByRole('status')).toContainText('There are no notes to export.')
})
