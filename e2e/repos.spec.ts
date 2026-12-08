import { expect, type Page, test } from '@playwright/test'

// Followed repos (issue #33), one smoke test per flow of prototype v5. The clone is the stand-in
// git's tiny repo (fixtures/fake-git.mjs) and answers come from the stand-in claude. Repos live on
// the server's disk, so these run in order: the later flows use the repo the first one followed.
test.describe.configure({ mode: 'serial' })

// A repo is followed from + New › URL with Type "GitHub repo to follow" (2026-12-07 feedback).
async function openFollowDialog(page: Page) {
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /URL/ }).click()
  return page.getByRole('dialog', { name: 'Add a URL' })
}

async function tryFollow(page: Page, repo: string) {
  const dialog = page.getByRole('dialog', { name: 'Add a URL' })
  await dialog.getByLabel('Link', { exact: true }).fill(repo)
  await dialog.getByLabel('Type').selectOption({ label: 'GitHub repo to follow' })
  await dialog.getByRole('button', { name: 'Follow' }).click()
}

test('follows a public repo from + New › URL, and says why one is refused', async ({ page }) => {
  await page.goto('/')
  const dialog = await openFollowDialog(page)

  await tryFollow(page, 'not a repo')
  await expect(dialog.getByRole('alert')).toHaveText('Enter owner/name, like octo-labs/httpkit, or a github.com URL.')
  await tryFollow(page, 'octo-labs/private-thing')
  await expect(dialog.getByRole('alert')).toHaveText('Not found, or private. Only public repos can be followed.')
  await tryFollow(page, 'octo-labs/huge')
  await expect(dialog.getByRole('alert')).toHaveText('This repo is 210 MB, over the 200 MB limit. Not followed.')

  await tryFollow(page, 'https://github.com/octo-labs/httpkit')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/#\/repos$/)
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await expect(card).toContainText(/Pulled just now · under 1 MB · \d+ chunks/)

  await openFollowDialog(page)
  await tryFollow(page, 'octo-labs/httpkit')
  await expect(dialog.getByRole('alert')).toHaveText('You already follow this repo.')
})

// E2E-001 and E2E-009: follow answers at once; the card shows Indexing… with Ask disabled (its name
// says why), then ready with its chunk count. fake-git's "slow" repo has thousands of files, so
// indexing lasts long enough to see.
test('follows a repo and watches it index, with Ask disabled until it is ready', async ({ page }) => {
  await page.goto('/')
  await openFollowDialog(page)
  await tryFollow(page, 'octo-labs/slow-notes')

  const card = page.getByRole('article', { name: 'octo-labs/slow-notes' })
  await expect(card).toContainText('Indexing…')
  await card.getByLabel('Ask this repo').fill('How are retries noted?')
  await expect(card.getByRole('button', { name: 'Ask (after indexing)' })).toBeDisabled()

  await expect(card).toContainText(/Pulled just now · \d+ MB · \d+ chunks/, { timeout: 30_000 })
  await expect(card.getByRole('button', { name: 'Ask', exact: true })).toBeEnabled()

  await card.getByRole('button', { name: 'Unfollow' }).click() // the later flows expect httpkit alone
  await expect(card).toHaveCount(0)
})

// E2E-008 (UF-008, GD-017): an index that fails says so with Ask disabled; Refresh retries it.
// fake-git's "broken" repo has a file the indexer can't read until a fetch fixes it.
test('says why indexing failed, and Refresh indexes the repo again', async ({ page }) => {
  await page.goto('/')
  await openFollowDialog(page)
  await tryFollow(page, 'octo-labs/broken-index')

  const card = page.getByRole('article', { name: 'octo-labs/broken-index' })
  await expect(card.getByRole('alert')).toHaveText("Couldn't index this repo. Press Refresh to try again.")
  await expect(card.getByRole('button', { name: 'Ask (after Refresh)' })).toBeDisabled()

  await card.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(card).toContainText(/Pulled just now · under 1 MB · \d+ chunks/)
  await expect(card.getByRole('alert')).toHaveCount(0)

  await card.getByRole('button', { name: 'Unfollow' }).click() // the later flows expect httpkit alone
  await expect(card).toHaveCount(0)
})

// E2E-011 (design D-16): the helper's 503 index-busy is said in words, and other tabs still work.
// Holding the preview server's real index file from the test runner isn't possible once earlier
// tests have opened it, so the helper's answer is stood in here; the 503 itself is TC-025.
test('says repos are open in another Commonplace, and other tabs still work', async ({ page }) => {
  await page.route('**/api/repos', (request) => request.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'index-busy' }) }))
  await page.goto('/#/repos')
  await expect(page.getByRole('alert')).toHaveText('Repos are open in another Commonplace.')
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'New' })).toBeVisible()
})

test('asks a repo how something runs and shows the call trace, every step open', async ({ page }) => {
  await page.goto('/#/repos')
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await card.getByLabel('Ask this repo').fill('How does this repo handle retries?')
  await card.getByRole('button', { name: 'Ask' }).click()

  const trace = card.getByRole('region', { name: 'How control flows' })
  await expect(trace.getByRole('heading')).toHaveText('How control flows · 4 steps')
  const steps = trace.locator('.repo-step')
  await expect(steps).toHaveCount(4)
  for (const step of await steps.all()) await expect(step).toHaveAttribute('open', '') // F4: all open at first
  await expect(steps.first()).toContainText('createClient()')
  await expect(steps.first()).toContainText('src/client.ts:1-3')
  await expect(trace).toContainText('↓ calls withRetry(send)')
  await expect(trace).toContainText('↺ back to step 3 until 3 tries are used')
  // The helper checks each cited file: a made-up one says so instead of passing as real.
  await expect(steps.nth(3)).toContainText('src/nowhere.ts:1 (not in the chunks given)')
  // Security F-12: every answer says it is AI-generated (E2E-002 step 5).
  await expect(card.getByRole('note')).toHaveText('AI-generated from retrieved chunks; verify before running anything')

  // The cited lines come from the clone itself.
  await steps.nth(2).getByRole('button', { name: 'Show code' }).click()
  await expect(steps.nth(2).locator('pre')).toContainText('export async function withRetry(send')

  await trace.getByRole('button', { name: 'Collapse all' }).click()
  for (const step of await steps.all()) await expect(step).not.toHaveAttribute('open', '')
  await trace.getByRole('button', { name: 'Expand all' }).click()
  await expect(steps.first()).toHaveAttribute('open', '')

  // A question with no control flow gets its sources instead.
  await card.getByLabel('Ask this repo').fill('What license is it under?')
  await card.getByRole('button', { name: 'Ask' }).click()
  await expect(card.getByRole('region', { name: 'Sources' })).toContainText('LICENSE:1-3')
  await expect(card.getByRole('region', { name: 'How control flows' })).toHaveCount(0)
})

// E2E-007 (UF-007, GD-010): words that match no chunk get a message, and Claude is not asked.
test('says when nothing in the repo matches the question', async ({ page }) => {
  await page.goto('/#/repos')
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await card.getByLabel('Ask this repo').fill('zxqv flurble quombat')
  await card.getByRole('button', { name: 'Ask' }).click()
  await expect(card.getByRole('alert')).toHaveText('Nothing in this repo matches those words. Try other words.')
  await expect(card.locator('.repo-answer')).toHaveCount(0)
})

// E2E-010 (UF-010, GD-006): a session offering a tool besides StructuredOutput is stopped. The
// question names the client so it matches a chunk and reaches Claude.
test("says Claude Code couldn't answer when the session offers a tool", async ({ page }) => {
  await page.goto('/#/repos')
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await card.getByLabel('Ask this repo').fill('use a tool please on the client')
  await card.getByRole('button', { name: 'Ask' }).click()
  await expect(card.getByRole('alert')).toHaveText("Claude Code couldn't answer this. Try again, or ask it another way.")
  await expect(card.locator('.repo-answer')).toHaveCount(0)
})

test('refreshes a followed repo, then unfollows it', async ({ page }) => {
  await page.goto('/#/repos')
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await card.getByRole('button', { name: 'Refresh' }).click()
  await expect(card).toContainText('Pulled just now')
  await expect(card.getByRole('alert')).toHaveCount(0)

  await card.getByRole('button', { name: 'Unfollow' }).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByText('No repos yet. Follow a public GitHub repo from + New › URL.')).toBeVisible()
})

// Review #1 (ADR 0012): Delete all data removes the followed repos too, and the index with them.
test('Delete all data leaves no followed repos', async ({ page }) => {
  await page.goto('/')
  await openFollowDialog(page)
  await tryFollow(page, 'octo-labs/httpkit')
  const card = page.getByRole('article', { name: 'octo-labs/httpkit' })
  await expect(card).toContainText(/\d+ chunks/)

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Delete all data' }).click()
  await page.getByRole('button', { name: 'Yes, delete everything' }).click()
  await expect(page).toHaveURL(/#\/you$/) // Delete all reloads to the empty You screen when done
  await page.goto('/#/repos')
  await expect(page.getByText('No repos yet. Follow a public GitHub repo from + New › URL.')).toBeVisible()
  await page.reload() // the list comes from the helper, not the tab
  await expect(card).toHaveCount(0)
})

// 2026-12-07 feedback: a repo link saved as a page (or listed in a digest) is offered Follow repo
// in its draft; following it clones the repo and takes the draft out of the inbox.
test('a GitHub repo link picks the repo Type by itself, and its draft offers Follow repo', async ({ page }) => {
  // No page title fetch leaves the test: the draft offers Follow repo either way.
  await page.route('**/api/page-meta?**', (route) => route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }))
  await page.goto('/')
  const dialog = await openFollowDialog(page)
  await dialog.getByLabel('Link', { exact: true }).fill('https://github.com/octo-labs/linkkit')
  await expect(dialog.getByLabel('Type')).toHaveValue('repo')
  await dialog.getByLabel('Type').selectOption({ label: 'Page, post or video' })
  await dialog.getByRole('button', { name: 'Add' }).click()

  await expect(page).toHaveURL(/#\/you$/)
  await expect(page.getByText('This is the GitHub repo octo-labs/linkkit.')).toBeVisible()
  await page.getByRole('button', { name: 'Follow repo' }).click()
  await expect(page).toHaveURL(/#\/repos$/)
  await expect(page.getByRole('article', { name: 'octo-labs/linkkit' })).toContainText(/\d+ chunks/)
  await page.goto('/#/you')
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem')).toHaveCount(0)
})
