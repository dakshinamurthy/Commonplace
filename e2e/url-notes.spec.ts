import { noteScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { upload } from './fixtures/upload'

const LINK = 'https://example.com/blog/agent-loops'
const TITLE = 'Agent loops explained'
const SUMMARY = 'Why the loop beats the chain for coding agents.'

// The endpoint answers from the page's head; tests answer for it so nothing reaches the internet.
async function stubPageMeta(page: Page, answer: { status: number; body: object }): Promise<void> {
  await page.route('**/api/page-meta?**', (route) => route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }))
}

async function openUrlDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /URL/ }).click()
  await expect(page.getByRole('dialog', { name: 'Add a URL' })).toBeVisible()
}

// E2E-001 (R-001, UF-001): + New on every screen, with Upload and URL; Escape and a click outside close it.
test('E2E-001 + opens a menu with Upload, URL, Folder and Saved on Instagram on the Inbox and Notes', async ({ page }) => {
  for (const screen of ['/#/inbox', '/#/notes']) {
    await page.goto(screen)
    await page.getByRole('button', { name: 'New', exact: true }).click()
    const menu = page.getByRole('menu')
    // Icons since 2026-12-03, so each item is found by its name, not by visible words.
    await expect(menu.getByRole('menuitem')).toHaveCount(6)
    await expect(menu.getByRole('menuitem').nth(0)).toHaveAccessibleName(/Upload/)
    await expect(menu.getByRole('menuitem').nth(1)).toHaveAccessibleName(/URL/)
    await expect(menu.getByRole('menuitem').nth(2)).toHaveAccessibleName(/Folder/)
    await expect(menu.getByRole('menuitem').nth(3)).toHaveAccessibleName(/Saved on Instagram/)
    await expect(menu.getByRole('menuitem').nth(4)).toHaveAccessibleName(/Recipe/)
    await expect(menu.getByRole('menuitem').nth(5)).toHaveAccessibleName(/Repo$/)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('heading', { name: 'Commonplace' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
})

// E2E-002 (R-003, R-004, R-006, UF-002): a link becomes a fetched draft, then a note with no screenshot.
test('E2E-002 a URL is fetched into a draft and kept as a link note that survives reload', async ({ page }) => {
  await stubPageMeta(page, { status: 200, body: { title: TITLE, summary: SUMMARY } })
  await page.goto('/#/you')
  await openUrlDialog(page)
  await page.getByLabel('Link', { exact: true }).fill(LINK)
  await page.getByRole('button', { name: 'Add', exact: true }).click()

  await expect(page).toHaveURL(/#\/you$/)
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
  await expect(page.getByRole('list', { name: 'You' }).getByRole('link', { name: TITLE })).toBeVisible()
})

// E2E-004 (R-005, UF-006): a page that cannot be read, or an http link, still ends in a note.
test('E2E-004 when the title cannot be fetched the user types it and keeps the note', async ({ page }) => {
  await stubPageMeta(page, { status: 502, body: { error: 'unreadable' } })
  for (const link of ['https://example.com/private', 'http://example.com/plain']) {
    await page.goto('/#/you')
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
  await page.goto('/#/you')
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
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem')).toHaveCount(0)
})

const card = (page: Page, url: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name: url, exact: true }) })

// E2E-006 (R-007, UF-004): every link is a card with edit and delete, on a kept note and on a draft.
test('E2E-006 a link card edits its address in place, refuses a bad one, and deletes', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill('Two links')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/a\nhttps://example.com/b\nhttps://example.com/wrong')

  // On the draft: the bin takes one out before Keep.
  await page.getByRole('list', { name: 'Links' }).getByRole('button', { name: 'Delete link https://example.com/wrong' }).click()
  await expect(page.getByLabel('URLs', { exact: true })).toHaveValue('https://example.com/a\nhttps://example.com/b')
  await page.getByRole('button', { name: 'Keep' }).click()
  // The draft has the same link pencils; wait for the note, or the click lands on the draft (CI run 47120331853).
  await expect(page.getByRole('heading', { name: 'Two links', exact: true })).toBeVisible()

  // On the note: the pencil edits in place; a bad address is refused; Escape cancels.
  await page.getByRole('button', { name: 'Edit link https://example.com/a' }).click()
  await page.getByLabel('Link address', { exact: true }).fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Save link', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  await page.getByLabel('Link address', { exact: true }).press('Escape')
  await page.getByRole('button', { name: 'Edit link https://example.com/a' }).click()
  await page.getByLabel('Link address', { exact: true }).fill('https://example.com/a2')
  await page.getByLabel('Link address', { exact: true }).press('Enter')
  await expect(card(page, 'https://example.com/a2')).toBeVisible()
  await page.getByRole('button', { name: 'Delete link https://example.com/b' }).click()
  await expect(card(page, 'https://example.com/b')).toHaveCount(0)

  await page.reload()
  const links = page.getByRole('list', { name: 'URLs', exact: true }).getByRole('link')
  await expect(links).toHaveText(['https://example.com/a2'])
})

// E2E-007 (R-008, UF-005): Delete note is an icon with a name a screen reader says. Editing is in
// place on each attribute since note attributes R-002, so there is no Edit note button any more.
test('E2E-007 the note has a Delete note icon and its fields edit in place', async ({ page }) => {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill('Iconic')
  await page.getByRole('button', { name: 'Keep' }).click()

  const remove = page.getByRole('button', { name: 'Delete note', exact: true })
  await expect(remove.locator('svg')).toBeAttached()
  await expect(remove).toHaveText('')
  await expect(page.getByRole('button', { name: 'Edit note', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit title' }).locator('svg')).toBeAttached()

  await remove.click()
  await page.getByRole('group', { name: 'Confirm delete note' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Iconic', exact: true })).toBeVisible()
  await remove.click()
  await page.getByRole('button', { name: 'Yes, delete note' }).click()
  await expect(page).toHaveURL(/#\/you$/)
})

// E2E-003 (R-002, UF-003): Upload is its own dialog: disabled until a file, Cancel adds nothing.
test('E2E-003 + New › Upload takes a screenshot to a draft, and Cancel adds nothing', async ({ page }) => {
  await page.goto('/#/you')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Upload/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Upload a screenshot' })
  await expect(dialog.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/#\/you$/)

  await upload(page, await noteScreenshot(page))
  await expect(page).toHaveURL(/#\/you$/)
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  await expect(page.getByLabel('Title', { exact: true })).toBeVisible()
})

// E2E-011 (R-013): the Inbox is a grid of draft cards; a card opens the split view.
test('E2E-011 drafts show as cards; a card opens its review beside the others, and Close returns', async ({ page }) => {
  await stubPageMeta(page, { status: 200, body: { title: TITLE, summary: SUMMARY } })
  await page.goto('/#/you')
  for (const link of ['https://example.com/one', 'https://example.com/two']) {
    await openUrlDialog(page)
    await page.getByLabel('Link', { exact: true }).fill(link)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(TITLE)
  }
  await upload(page, await noteScreenshot(page))

  await page.getByRole('button', { name: 'Close draft' }).click()
  const cards = page.getByRole('list', { name: 'You' }).getByRole('listitem')
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toContainText('Screenshot')
  await expect(cards.nth(1)).toContainText(TITLE)
  await expect(cards.nth(1)).toContainText('Link')
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0)

  await cards.nth(1).getByRole('button').click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(TITLE)
  await expect(cards.nth(1).getByRole('button')).toHaveAttribute('aria-current', 'true')
  await cards.nth(0).getByRole('button').click()
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0)

  await cards.nth(2).getByRole('button').click()
  await page.getByRole('button', { name: 'Keep' }).click()
  // Keep opens the new note once the store has saved it; going back before then would be undone.
  await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible()
  await page.getByRole('link', { name: /^You/ }).click()
  await expect(cards.filter({ hasText: 'Draft' })).toHaveCount(2)
})

// E2E-008 (R-009): the notice says what stays in the browser and the one thing that goes online.
test('E2E-008 the notice says notes stay on this computer and only link titles are fetched', async ({ page }) => {
  for (const screen of ['/#/inbox', '/#/notes']) {
    await page.goto(screen)
    const notice = page.getByRole('note')
    await expect(notice).toContainText('Your notes, screenshots and tags stay on this computer')
    await expect(notice).toContainText('Commonplace goes online only to fetch the title of a link you add, to send the text read from a screenshot (never the image), including one from Folder watch, to Claude, through your claude command, to classify it and suggest a title and tags, when you run a recipe, including scheduled runs, which Claude Code carries out in your browser, and when you ask Claude about a PDF')
    await expect(notice).toContainText('Recipes and the documents you give them stay on this computer in ~/.commonplace.')
    // TC-038 (R-013, D-20): the models come once from npm run pdf:setup; conversion is then offline.
    await expect(notice).toContainText("PDFs are converted on this computer, offline: npm run pdf:setup downloads the converter's models once.")
  }
})

// E2E-009 (R-011, UF-008): a link already kept is flagged on the new draft; Keep still works.
test('E2E-009 a URL draft for a link already saved says so and can still be kept', async ({ page }) => {
  await stubPageMeta(page, { status: 200, body: { title: TITLE, summary: SUMMARY } })
  for (const round of [1, 2]) {
    await page.goto('/#/you')
    await openUrlDialog(page)
    await page.getByLabel('Link', { exact: true }).fill(LINK)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(TITLE)
    if (round === 1) {
      await expect(page.getByText(/You may already have this/)).toHaveCount(0)
      await page.getByRole('button', { name: 'Keep' }).click()
      await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible()
    }
  }
  const hint = page.getByText(/You may already have this/)
  await expect(hint).toContainText(`You may already have this: ${TITLE}`)
  await page.getByLabel('Title', { exact: true }).fill('Second copy')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'Second copy', exact: true })).toBeVisible()
})
