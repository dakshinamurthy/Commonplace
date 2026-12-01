import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { blankScreenshot, upload } from './upload'

// The rules fixtures of the test plan (`rules-custom-watch.md`, `rules-maybe.md`), read from disk.
export function rulesFixture(name: string): string {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
}

// Serves the given text instead of the real rules file, the way an edit to the file would.
export async function serveRules(page: Page, markdown: string): Promise<void> {
  await page.route('**/rules/viewing-rules.md', (route) => route.fulfill({ body: markdown, contentType: 'text/markdown' }))
}

// Pre-condition of E2E-008 and E2E-013: a kept note with the findings of E2E-005 entered, panel open.
export async function openWithSkimFindings(page: Page): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill('Agent talk')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'Agent talk' })).toBeVisible()
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await page.getByLabel('Goal', { exact: true }).fill('learn agent loops')
  await page.getByLabel('Reviewed', { exact: true }).selectOption('transcript')
  await page.getByLabel('Segment start', { exact: true }).fill('10:38')
  await page.getByLabel('Segment end', { exact: true }).fill('16:40')
  await page.getByLabel('Off-goal', { exact: true }).check()
}
