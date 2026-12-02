import { expect, type Page, test } from '@playwright/test'

const LINK = 'https://example.com/blog/agent-loops'
const TITLE = 'Agent loops explained'
const SUMMARY = 'Why the loop beats the chain for coding agents.'

// The endpoint answers from the page's head; tests answer for it so nothing reaches the internet.
async function stubPageMeta(page: Page, answer: { status: number; body: object }): Promise<void> {
  await page.route('**/api/page-meta?**', (route) => route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }))
}

async function openUrlDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: '+ New' }).click()
  await page.getByRole('menuitem', { name: /URL/ }).click()
  await expect(page.getByRole('dialog', { name: 'Add a URL' })).toBeVisible()
}

// E2E-001 (R-001, UF-001): + New on every screen, with Upload and URL; Escape and a click outside close it.
test('E2E-001 + New opens a menu with Upload and URL on the Inbox and Notes', async ({ page }) => {
  for (const screen of ['/#/inbox', '/#/notes']) {
    await page.goto(screen)
    await page.getByRole('button', { name: '+ New' }).click()
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitem')).toHaveText([/Upload/, /URL/])
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }
  await page.getByRole('button', { name: '+ New' }).click()
  await page.getByRole('heading', { name: 'Commonplace' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
})

// E2E-002 (R-003, R-004, R-006, UF-002): a link becomes a fetched draft, then a note with no screenshot.
test('E2E-002 a URL is fetched into a draft and kept as a link note that survives reload', async ({ page }) => {
  await stubPageMeta(page, { status: 200, body: { title: TITLE, summary: SUMMARY } })
  await page.goto('/#/notes')
  await openUrlDialog(page)
  await page.getByLabel('Link', { exact: true }).fill(LINK)
  await page.getByRole('button', { name: 'Add', exact: true }).click()

  await expect(page).toHaveURL(/#\/inbox$/)
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(TITLE)
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(SUMMARY)
  await expect(page.getByText('Title and summary come from the page itself.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toHaveCount(0)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: LINK })).toHaveAttribute('href', LINK)
  await expect(page.getByRole('img', { name: 'Original screenshot' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible()
  await page.getByRole('searchbox').fill('loops')
  await expect(page.getByRole('list', { name: 'Notes' }).getByRole('link', { name: TITLE })).toBeVisible()
})

// E2E-004 (R-005, UF-006): a page that cannot be read, or an http link, still ends in a note.
test('E2E-004 when the title cannot be fetched the user types it and keeps the note', async ({ page }) => {
  await stubPageMeta(page, { status: 502, body: { error: 'unreadable' } })
  for (const link of ['https://example.com/private', 'http://example.com/plain']) {
    await page.goto('/#/inbox')
    await openUrlDialog(page)
    await page.getByLabel('Link', { exact: true }).fill(link)
    await page.getByRole('button', { name: 'Add', exact: true }).click()

    await expect(page.getByRole('alert')).toHaveText("Couldn't get this page's title. Type it yourself.")
    await page.getByLabel('Title', { exact: true }).fill(`Typed for ${link}`)
    await page.getByRole('button', { name: 'Keep' }).click()
    await expect(page.getByRole('heading', { name: `Typed for ${link}`, exact: true })).toBeVisible()
  }
})

// E2E-005 (R-003, UF-007): bad input is refused inside the dialog, which stays open; Cancel adds nothing.
test('E2E-005 the URL dialog refuses a non-link and a home page and Cancel adds nothing', async ({ page }) => {
  await page.goto('/#/inbox')
  await openUrlDialog(page)
  const dialog = page.getByRole('dialog', { name: 'Add a URL' })
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()

  await page.getByLabel('Link', { exact: true }).fill('nope')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Paste a full address that starts with http:// or https://.')
  await page.getByLabel('Link', { exact: true }).fill('https://x.com')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('x.com is a home page. Paste the address of the page itself.')

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Drafts (0)' })).toBeVisible()
})
