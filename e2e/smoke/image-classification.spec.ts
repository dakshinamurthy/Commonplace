import { expect, test } from '@playwright/test'
import { textScreenshot } from '../fixtures/textImage'
import { upload } from '../fixtures/upload'

// Smoke flow for image classification (#31), steps agreed with the user on 2026-12-06. It runs
// against the real app on a throwaway database (verify.launch in .sdlc/config.yaml) and spends
// three real Claude runs, one per screenshot, so its checks name a type but not Claude's wording.
const RECIPE = ['How to turn on two-step sign-in on LinkedIn', '1. Open Settings and privacy', '2. Choose Sign in and security', '3. Turn on Two-step verification and follow the prompts']
const PROMPTS = ['Three prompts for a weekly review', 'Summarise my week in five bullet points.', 'List the three things I am proudest of this week.', 'Suggest one habit to try next week.']
const ARTICLE = ['City parks get more trees', 'The council planted 400 trees this spring across six parks,', 'and plans another 600 next year after residents asked for more shade.']

test('screenshots are classified as recipe, prompt set and content, and one is kept', async ({ page }) => {
  await test.step('1 Open the app and see the Inbox', async () => {
    await page.goto('/#/you')
    await expect(page.getByRole('button', { name: 'New', exact: true })).toBeVisible()
  })

  await test.step('2 Upload a how-to screenshot; it is classified as a recipe and offers Make a recipe', async () => {
    await upload(page, await textScreenshot(page, 'how-to.png', RECIPE))
    await expect(page.getByText(/Claude classified this as a recipe\b/)).toBeVisible({ timeout: 120_000 })
    await expect(page.getByRole('button', { name: 'Make a recipe' })).toBeVisible()
  })

  await test.step('3 Upload a screenshot of prompts; it is a prompt set, each prompt copyable, with both offers', async () => {
    await upload(page, await textScreenshot(page, 'prompts.png', PROMPTS))
    await expect(page.getByText(/Claude classified this as a prompt set\b/)).toBeVisible({ timeout: 120_000 })
    await expect(page.getByRole('button', { name: /^Copy prompt / }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Keep as prompts' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Make a recipe' })).toBeVisible()
  })

  await test.step('4 Upload an article screenshot; it is content, and Keep makes a note', async () => {
    await upload(page, await textScreenshot(page, 'article.png', ARTICLE))
    await expect(page.getByText(/Claude classified this as content\b/)).toBeVisible({ timeout: 120_000 })
    await page.getByRole('button', { name: 'Keep', exact: true }).click()
    await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  })

  await test.step('5 The Notes list shows the kept note', async () => {
    await page.goto('/#/notes')
    await expect(page.getByRole('link').filter({ hasText: /./ }).first()).toBeVisible()
    await expect(page.getByText('No notes yet')).toHaveCount(0)
  })
})
