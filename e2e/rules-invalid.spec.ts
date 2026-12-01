import { expect, type Page, test } from '@playwright/test'
import { openWithSkimFindings, rulesFixture, serveRules } from './fixtures/watch'

const verdictRegion = (page: Page) => page.getByRole('region', { name: 'Verdict' })

// E2E-013 / TC-013 (R-015, D-22): invalid rules give a row-numbered error and no verdict, not even the earlier one.
test('rules with an unknown verdict show a row error and no verdict', async ({ page }) => {
  await openWithSkimFindings(page)
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(verdictRegion(page)).toContainText('Skim · 10:38–16:40')

  await serveRules(page, rulesFixture('rules-maybe.md'))
  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    'Rules error, row 4: unknown verdict "Maybe" (expected one of: Not enough evidence, Go to the source, Skim, Watch, Skip)',
  )
  await expect(verdictRegion(page)).toHaveCount(0)
})

// TC-033: the rules file cannot be fetched.
test('a rules file that cannot be fetched shows one message and no verdict', async ({ page }) => {
  await openWithSkimFindings(page)
  await page.route('**/rules/viewing-rules.md', (route) => route.fulfill({ status: 404, body: 'gone' }))

  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByRole('alert')).toHaveText('Rules error: could not load the rules file')
  await expect(verdictRegion(page)).toHaveCount(0)
})

// TC-SEC-006 / D-22: a refused custom file does not quietly leave the default rules in charge.
test('a custom file over 256 KB is refused and Classify gives the error, not a default verdict', async ({ page }) => {
  await openWithSkimFindings(page)

  await page.getByLabel('Load rules file').setInputFiles({ name: 'big.md', mimeType: 'text/markdown', buffer: Buffer.alloc(257 * 1024, 'x') })

  await expect(page.getByRole('alert')).toHaveText('Rules error: the file is over the limit of 256 KB')
  await page.getByRole('button', { name: 'Classify' }).click()
  await expect(page.getByRole('alert')).toHaveText('Rules error: the file is over the limit of 256 KB')
  await expect(verdictRegion(page)).toHaveCount(0)
})

// TC-SEC-006: a hostile field name in a custom file is a row error.
test('a custom file with a __proto__ field is refused with its row', async ({ page }) => {
  await openWithSkimFindings(page)
  const body = rulesFixture('rules-custom-watch.md').replace('| Watch | always |', '| Watch | __proto__ = true | x |\n| Watch | always |')

  await page.getByLabel('Load rules file').setInputFiles({ name: 'proto.md', mimeType: 'text/markdown', buffer: Buffer.from(body) })
  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByRole('alert')).toContainText('Rules error, row 1: unknown field "__proto__"')
  await expect(verdictRegion(page)).toHaveCount(0)
})
