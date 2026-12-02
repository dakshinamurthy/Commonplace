import { expect, type Page, test } from '@playwright/test'
import { openWithSkimFindings, rulesFixture } from './fixtures/watch'

const BANNER = 'Using custom rules from rules-custom-watch.md (this tab only)'
const custom = { name: 'rules-custom-watch.md', mimeType: 'text/markdown', buffer: Buffer.from(rulesFixture('rules-custom-watch.md')) }
const verdictRegion = (page: Page) => page.getByRole('region', { name: 'Verdict' })
const useDefault = (page: Page) => page.getByRole('button', { name: 'Use default rules' })

// E2E-022 / TC-043 (R-014): the button drops the custom file, the banner goes, and the next Classify reads the served rules.
test('Use default rules drops the custom file and the next Classify uses the served rules', async ({ page }) => {
  await openWithSkimFindings(page)
  await expect(useDefault(page)).toHaveCount(0)

  await page.getByLabel('Load rules file').setInputFiles(custom)
  await expect(page.getByText(BANNER)).toBeVisible()
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdictRegion(page)).toContainText('Custom says watch')

  const requested = page.waitForRequest('**/rules/viewing-rules.md')
  await useDefault(page).click()

  await expect(page.getByText(BANNER)).toHaveCount(0)
  await expect(useDefault(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Classify' }).click()
  await requested
  await expect(verdictRegion(page)).toContainText('Skim · 10:38–16:40')
})

// E2E-022 / TC-043 (R-015, D-22): a held file that failed to load can be dropped too, and its error goes with it.
test('Use default rules also works when the held custom file is invalid', async ({ page }) => {
  await openWithSkimFindings(page)

  await page.getByLabel('Load rules file').setInputFiles({ name: 'big.md', mimeType: 'text/markdown', buffer: Buffer.alloc(257 * 1024, 'x') })
  await expect(page.getByRole('alert')).toHaveText('Rules error: the file is over the limit of 256 KB')
  await expect(page.getByText('Using custom rules from big.md (this tab only)')).toBeVisible()

  await useDefault(page).click()

  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Using custom rules from big.md (this tab only)')).toHaveCount(0)
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdictRegion(page)).toContainText('Skim · 10:38–16:40')
})

// A file can be loaded again after dropping it.
test('a custom file can be loaded again after Use default rules', async ({ page }) => {
  await openWithSkimFindings(page)
  await page.getByLabel('Load rules file').setInputFiles(custom)
  await useDefault(page).click()

  await page.getByLabel('Load rules file').setInputFiles(custom)

  await expect(page.getByText(BANNER)).toBeVisible()
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdictRegion(page)).toContainText('Custom says watch')
})
