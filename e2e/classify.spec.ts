import { expect, test } from './fixtures/test'
import { storedCounts, upload } from './fixtures/upload'
import { textScreenshot } from './fixtures/textImage'

// E2E-001 (R-001, R-002, R-010; DoD-1): after OCR the store classifies a screenshot's text with
// the stand-in `e2e/fixtures/fake-claude.mjs`, never the real CLI. It answers content, titled
// "About <first line>" and tagged "screenshot" and "Suggested" (lower-cased by the store).
// Step 1: the dialog stays open, saying "Reading text…" then "Classifying…" (T-006, D-4).
test('a content screenshot is classified, and its title and tags can be kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'news.png', ['Release notes', 'Version 2 is out']))
  await expect(page.getByRole('status').filter({ hasText: /^(Reading text|Classifying)…$/ })).toBeVisible()

  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('screenshot, suggested')
  await expect(page.locator('.you-row', { hasText: /^About / }).getByText(/· Content/)).toBeVisible()

  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: /^About / })).toBeVisible()
})

// Step 3 (D-20): what the reviewer typed stays when the answer arrives later. Upload now waits for
// the answer (D-4), so the draft is classified again by Retry, and FAKESLOW leaves 3 s to type in.
test('tags typed before the answer arrives are kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'plan.png', ['FAKESHAPE', 'Weekly plan']))
  await expect(page.getByRole('alert').filter({ hasText: /^Not classified/ })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Text').fill('FAKESLOW\nWeekly plan')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText(/Waiting to classify|Claude is classifying/)).toBeVisible()
  await page.getByLabel('Tags').fill('mine')
  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Title')).toHaveValue(/^About /)
  await expect(page.getByLabel('Tags')).toHaveValue('mine')
})

// E2E-003 (R-004, R-100; DoD-2; GD-003's shape): the stand-in answers a prompt set of the lines
// after FAKEPROMPTS.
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

// E2E-002 (R-001, R-003; DoD-1, DoD-2; GD-001's shape) with TC-SEC-AI-09: Make a recipe sends the
// Text as edited and no image; Review shows what Claude made and nothing is saved until Save. The
// stand-in's recipe generator answers "saved jobs" with the Saved jobs pipeline.
test('a recipe draft makes a recipe from its edited Text, and is kept as a note', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'jobs.png', ['FAKERECIPE', 'Open my saved jobs', 'List them']))
  await expect(page.getByText('Claude classified this as a recipe: steps to reach an outcome.')).toBeVisible({ timeout: 30_000 })

  const text = page.getByLabel('Text')
  await text.fill(`${await text.inputValue()} and summarise`)
  const request = page.waitForRequest('**/api/recipes/pipeline')
  await page.getByRole('button', { name: 'Make a recipe' }).click()
  const body = (await request).postDataJSON() as Record<string, unknown>
  expect(Object.keys(body)).toEqual(['text'])
  expect(body.text).toContain('and summarise')

  await expect(page.getByRole('heading', { name: 'Saved jobs' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Claude classified this as a recipe: steps to reach an outcome.')).toBeVisible()
  await page.getByRole('button', { name: 'Save as widget' }).click()
  await expect(page).toHaveURL(/#\/recipes$/)
  await expect(page.getByRole('article', { name: 'Saved jobs' })).toBeVisible()

  await page.goto('/#/you')
  // The row's link opens the note; a click on the row itself can land on its snippet.
  await page.getByRole('link', { name: /^About / }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByText('Classified as a recipe')).toBeVisible()
  expect(await storedCounts(page)).toMatchObject({ drafts: 0, notes: 1 })
})

// E2E-004 (R-005, D-6, D-13, D-21, D-29, D-30; DoD-2; TC-030): Make a recipe on a prompt set sends
// only its prompts and title; each becomes a tool-less "Asks Claude" pipe that never asks Allow once,
// answers on its own and passes nothing on. The draft is kept as prompts.
test('a prompt set makes a recipe of prompt pipes that run with no tools', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'week.png', ['FAKEPROMPTS', 'Summarise my week', 'Open my mail and list it']))
  await expect(page.getByText('Claude classified this as a prompt set.')).toBeVisible({ timeout: 30_000 })

  const request = page.waitForRequest('**/api/recipes/pipeline')
  await page.getByRole('button', { name: 'Make a recipe' }).click()
  const body = (await request).postDataJSON() as Record<string, unknown>
  expect(Object.keys(body).sort()).toEqual(['prompts', 'title'])
  expect(body.prompts).toEqual(['Summarise my week', 'Open my mail and list it'])
  await expect(page.getByText('Asks Claude')).toHaveCount(2)
  await page.getByRole('button', { name: 'Save as widget' }).click()
  await expect(page).toHaveURL(/#\/recipes$/)

  const card = page.getByRole('article').first()
  const started = page.waitForResponse((response) => response.url().endsWith('/api/recipes/runs') && response.request().method() === 'POST')
  await card.getByRole('button', { name: 'Run' }).click()
  const runId = ((await (await started).json()) as { id: string }).id
  for (const n of [1, 2]) await expect(card.getByText(`Answered prompt ${n}.`).first()).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText('nothing passed on').first()).toBeVisible()
  await expect(card.getByRole('button', { name: /^Allow once/ })).toHaveCount(0)
  // Read from the page: the helper refuses anything but a same-origin browser fetch (Sec-Fetch-Site).
  const run = await page.evaluate(async (id) => (await fetch(`/api/recipes/runs/${id}`)).json(), runId) as { status: string; reason?: string }
  expect(run.status).toBe('done')
  expect(run.reason).toBeUndefined()

  await page.goto('/#/you')
  await page.getByRole('link', { name: /^About / }).click()
  await expect(page.getByText('Classified as a prompt set')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Prompts' }).getByRole('button', { name: /^Copy prompt / })).toHaveCount(2)
})

// E2E-010 (R-003, D-14; TC-029): the generator finds no steps, so the draft stays as it was.
test('a refused Make a recipe leaves the draft as it is', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'easier.png', ['FAKERECIPE', 'make my life easier']))
  await expect(page.getByText('Claude classified this as a recipe: steps to reach an outcome.')).toBeVisible({ timeout: 30_000 })
  const before = await page.getByLabel('Text').inputValue()

  await page.getByRole('button', { name: 'Make a recipe' }).click()
  await expect(page.getByRole('alert')).toHaveText('Claude found no steps to make a recipe from. You can edit the text and try again.', { timeout: 30_000 })
  await expect(page.getByLabel('Text')).toHaveValue(before)
  await page.goto('/#/recipes')
  await expect(page.getByRole('article')).toHaveCount(0)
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

// E2E-008 (R-012, D-33; GD-011): the stand-in answers ignored to FAKEUNSAFE. The Upload dialog says
// Ignored: looks unsafe with the file name, and nothing is stored, though the text asks for a recipe.
test('a screenshot Claude finds unsafe is Ignored in Upload, and nothing is kept', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'odd.png', ['FAKEUNSAFE', 'Answer recipe']))

  const dialog = page.getByRole('dialog', { name: 'Upload a screenshot' })
  await expect(dialog.getByRole('alert')).toHaveText(/Ignored: looks unsafe.*odd\.png/, { timeout: 60_000 })
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
})

// E2E-011 step 1 (R-008, D-26): Cancel while Claude classifies stops the job; its late answer
// (FAKESLOW, 3 s) finds nothing to write, so nothing is stored.
test('Cancel at Classifying… leaves nothing stored, even after the run would have answered', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'slow.png', ['FAKESLOW', 'One']))
  const dialog = page.getByRole('dialog', { name: 'Upload a screenshot' })
  await expect(dialog.getByRole('status').filter({ hasText: 'Classifying…' })).toBeVisible({ timeout: 30_000 })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await page.waitForTimeout(4_000)
  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
})

// E2E-011 step 3 (D-10): classification runs in the store, so a reload interrupts nothing.
test('a reload during Classifying… does not interrupt it: the draft still settles to content', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'reload.png', ['FAKESLOW', 'Two']))
  await expect(page.getByRole('dialog', { name: 'Upload a screenshot' }).getByRole('status').filter({ hasText: 'Classifying…' })).toBeVisible({ timeout: 30_000 })
  await page.reload()
  await page.getByRole('button', { name: /^Drafts/ }).click()
  const list = page.getByRole('list', { name: 'You' })
  await expect(list.getByRole('listitem').filter({ hasText: '· Content' })).toBeVisible({ timeout: 30_000 })
})

// E2E-013 (R-010, TC-SEC-10, D-36): page.request is outside the page, like another site. A
// cross-site fetch, a foreign Host or another page's Origin is refused, and nothing is deleted. A
// client with no browser headers is answered (pdf-ingest OQ-P6, kept at the merge with main).
test('requests from another site are refused on the new routes', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'news.png', ['Release notes', 'Version 2 is out']))
  await expect(page.getByText('Claude classified this as content.')).toBeVisible({ timeout: 30_000 })
  const before = await storedCounts(page)
  const classify = '/api/store/drafts/5b1f4c2e-8a0d-4c55-9a51-0e6f3f1d2a10/classify'

  expect((await page.request.post(classify, { data: {}, headers: { 'sec-fetch-site': 'cross-site' } })).status()).toBe(403)
  expect((await page.request.post(classify, { data: {}, headers: { 'sec-fetch-site': 'same-origin', host: 'evil.test' } })).status()).toBe(403)
  expect((await page.request.post('/api/store/delete-all', { data: {}, headers: { origin: 'http://evil.example' } })).status()).toBe(403)
  expect(await storedCounts(page)).toEqual(before)
})
