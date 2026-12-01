import { expect, test } from '@playwright/test'
import { openWithSkimFindings, rulesFixture, serveRules } from './fixtures/watch'

const BANNER = 'Using custom rules from rules-custom-watch.md (this tab only)'
const custom = { name: 'rules-custom-watch.md', mimeType: 'text/markdown', buffer: Buffer.from(rulesFixture('rules-custom-watch.md')) }

// E2E-008 / TC-008 (R-014): the rules are read fresh on each Classify, and a loaded file is for this tab only.
test('rules change without a rebuild, and a custom file applies to this tab only', async ({ page }) => {
  await openWithSkimFindings(page)
  const verdict = page.getByRole('region', { name: 'Verdict' })

  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdict).toContainText('Skim · 10:38–16:40')

  await serveRules(page, rulesFixture('rules-custom-watch.md'))
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdict).toContainText('Watch')
  await expect(verdict).toContainText('Custom says watch')

  await page.unroute('**/rules/viewing-rules.md')
  await page.getByLabel('Load rules file').setInputFiles(custom)
  await expect(page.getByText(BANNER)).toBeVisible()
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdict).toContainText('Custom says watch')

  await page.reload()
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await expect(page.getByText(BANNER)).toHaveCount(0)
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdict).toContainText('Skim · 10:38–16:40')
})

// The "Load custom rules…" button of wireframe 2 opens the file picker.
test('the Load custom rules button opens the file picker', async ({ page }) => {
  await openWithSkimFindings(page)

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Load custom rules…' }).click()

  expect((await chooser).isMultiple()).toBe(false)
})

// M-6 / D-14: the file's name is only text in the banner, and a loaded file stays while the panel is closed and opened.
test('a file name is shown as text, and the custom rules stay while the panel is reopened', async ({ page }) => {
  await openWithSkimFindings(page)
  const name = '<b id="pwned">x</b>.md'

  await page.getByLabel('Load rules file').setInputFiles({ ...custom, name })
  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await page.getByRole('button', { name: 'Worth watching?' }).click()

  await expect(page.getByText(`Using custom rules from ${name} (this tab only)`)).toBeVisible()
  await expect(page.locator('#pwned')).toHaveCount(0)
})
