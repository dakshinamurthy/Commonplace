import { expect, test } from './fixtures/test'
import { storedCounts, upload } from './fixtures/upload'
import { textScreenshot } from './fixtures/textImage'

// E2E-001 (R-001, R-002, R-010; DoD-1): after OCR the store classifies a screenshot's text with
// the stand-in `e2e/fixtures/fake-claude.mjs`, never the real CLI. It answers content, titled
// "About <first line>" and tagged "screenshot" and "Suggested" (lower-cased by the store).
// Step 1's dialog phases ("Reading text…", "Classifying…") arrive with T-006.
test('a content screenshot is classified, and its title and tags can be kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'news.png', ['Release notes', 'Version 2 is out']))

  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('screenshot, suggested')
  await expect(page.locator('.you-row', { hasText: /^About / }).getByText(/· Content/)).toBeVisible()

  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: /^About / })).toBeVisible()
})

// Step 3 (D-20): what the reviewer typed stays when the answer arrives later.
test('tags typed before the answer arrives are kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'plan.png', ['Weekly plan']))
  await page.getByLabel('Tags').fill('mine')
  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('mine')
})

// E2E-003 (R-004, R-100; DoD-2; GD-003's shape): the stand-in answers a prompt set of the lines
// after FAKEPROMPTS. Make a recipe is shown but disabled until T-012/T-013.
test('a prompt set lists its prompts, copies one, and is kept as prompts', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'prompts.png', ['FAKEPROMPTS', 'Summarise my week', 'List three wins', 'Plan Monday']))

  await expect(page.getByText('Claude classified this as a prompt set.')).toBeVisible({ timeout: 30_000 })
  const found = page.getByRole('list', { name: 'Prompts found' })
  await expect(found.getByRole('listitem')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Keep as prompts' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make a recipe' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep as note' })).toBeVisible()

  await page.getByRole('button', { name: 'Copy prompt 2' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('List three wins')

  await page.getByRole('button', { name: 'Keep as prompts' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByText('Classified as a prompt set')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Prompts' }).getByRole('button', { name: /^Copy prompt / })).toHaveCount(3)
})

// E2E-005 (R-006; DoD-3): the stand-in exits 1 on FAKEFAIL. The draft says Not classified with
// Retry, and Keep makes a plain note marked Not classified with its image and text.
test('a failed classification is Not classified with Retry, and Keep makes a plain note', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'fail.png', ['FAKEFAIL', 'Some text']))

  await expect(page.getByRole('alert').filter({ hasText: /^Not classified/ })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(page.locator('.you-row').getByText(/Not classified/)).toBeVisible()

  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('img', { name: 'Original screenshot' })).toBeVisible()
  await expect(page.getByText('Some text').first()).toBeVisible()
  await expect(page.getByText('Not classified', { exact: true })).toBeVisible()
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 1, notes: 1 })
})

// E2E-006 (R-006, R-007; DoD-3): a wrong-shaped answer is Not classified; Retry classifies the
// Text as the reviewer corrected it.
test('a wrong-shaped answer is Not classified, and Retry after editing the Text classifies it', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'shape.png', ['FAKESHAPE', 'Open my saved jobs']))
  await expect(page.getByRole('alert').filter({ hasText: /^Not classified/ })).toBeVisible({ timeout: 30_000 })

  const text = page.getByLabel('Text')
  await text.fill((await text.inputValue()).replace('FAKESHAPE', 'FAKERECIPE'))
  await page.getByRole('button', { name: 'Retry' }).click()

  await expect(page.getByText(/Waiting to classify|Claude is classifying/)).toBeVisible()
  await expect(page.getByText('Claude classified this as a recipe: steps to reach an outcome.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0)
})

// E2E-012 (R-006; P2): FAKESLEEP never answers within the queue's 30 s limit.
test('a run that takes longer than 30 s is Not classified with Retry', async ({ page }) => {
  test.slow()
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'sleep.png', ['FAKESLEEP', 'Hello']))
  await expect(page.getByRole('alert').filter({ hasText: /^Not classified/ })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
})
