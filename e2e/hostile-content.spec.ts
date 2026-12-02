import { expect, type Page, test } from '@playwright/test'
import { blankScreenshot, upload } from './fixtures/upload'
import { hostile } from './fixtures/textImage'

// The real bundled OCR worker reads the image, so the first read in a page takes a few seconds.
const OCR_WAIT = { timeout: 60_000 }
test.describe.configure({ timeout: 180_000 })

const IMG = '<img src=x onerror=alert(1)>'
const SCRIPT = '<script>window.pwned=1</script>'
const JS_URL = 'javascript:alert(1)'
const OK_URL = 'https://example.com/ok'
// A rules file whose name and reason are both hostile (F-6, F-7): text in the banner and the verdict.
const HOSTILE_RULES = {
  name: `${IMG}.md`,
  mimeType: 'text/markdown',
  buffer: Buffer.from(
    [
      '# Hostile rules',
      '',
      '## Signals',
      '',
      '- `goal` — what the reviewer wants from the video',
      '- `reference` — a checked reference, with `url` and `supports`',
      '',
      '## Decision table',
      '',
      '| Verdict | When | Reason |',
      '|---|---|---|',
      `| Watch | always | ${IMG} ${SCRIPT} ${JS_URL} for "{goal}", see {reference.url}, it supports {reference.supports} |`,
      '',
    ].join('\n'),
  ),
}

// E2E-018 / TC-SEC-007 (F-7, M-7, D-14, R-002, R-010, R-012): the sweep. Every screen that shows
// something a user, a screenshot or a rules file supplied, shown after a hostile payload went in.
// The dialog listener fails the test on any `alert`, `confirm` or `prompt`.
test.beforeEach(async ({ page }) => {
  page.on('dialog', async (dialog) => {
    const message = dialog.message()
    await dialog.dismiss()
    throw new Error(`a script ran: dialog "${message}"`)
  })
})

// What "rendered as text" means for the whole page, checked after every screen: no script ran, no
// element came from the payload, no event-handler attribute exists, and no link or form can run
// code or leave the app except as a plain http(s) address.
async function expectInert(page: Page): Promise<void> {
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false)
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
  await expect(page.locator('#root script, #root iframe, #root object, #root embed, #root form, #root style')).toHaveCount(0)
  const problems = await page.evaluate(() => {
    const found: string[] = []
    for (const element of document.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        if (/^on/i.test(name)) found.push(`<${element.tagName.toLowerCase()} ${name}>`)
        // eslint-disable-next-line no-control-regex -- browsers ignore leading control characters in a URL, so the check does too
        if (/^(href|src|action|formaction|data|srcdoc|xlink:href)$/i.test(name) && /^[\s\u0000-\u001f]*(javascript|vbscript|data):/i.test(value)) {
          found.push(`<${element.tagName.toLowerCase()} ${name}="${value}">`)
        }
      }
    }
    for (const link of document.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') ?? ''
      if (!/^(#\/|https?:\/\/)/.test(href)) found.push(`<a href="${href}">`)
    }
    return found
  })
  expect(problems).toEqual([])
}

async function openNote(page: Page, title: string): Promise<void> {
  await page.getByRole('list', { name: 'Notes' }).getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

// Step 1 and 2 of E2E-018 in the Inbox: the OCR text, the URL field, the title and the tags.
async function captureHostileNote(page: Page): Promise<void> {
  await page.goto('/#/inbox')
  await upload(page, await hostile(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/javascript/i, OCR_WAIT)
  await expect(page.locator('a[href^="javascript" i]')).toHaveCount(0)
  await expectInert(page)

  await page.getByLabel('URLs', { exact: true }).fill(`${JS_URL}\n${OK_URL}`)
  const links = page.getByRole('list', { name: 'Links' })
  await expect(links.getByRole('link')).toHaveCount(1)
  await expect(links.getByRole('link')).toHaveAttribute('href', OK_URL)
  await expect(links.getByText(JS_URL, { exact: true })).toBeVisible()
  await page.getByLabel('Title', { exact: true }).fill(IMG)
  await page.getByLabel('Tags', { exact: true }).fill(IMG)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  await expectInert(page)

  await page.getByLabel('URLs', { exact: true }).fill(OK_URL)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: IMG, exact: true })).toBeVisible()
}

test('E2E-018 OCR text, title, tags and URLs of a kept note are text, and a script address is never a link', async ({ page }) => {
  await captureHostileNote(page)

  // OCR may read "alert (1)" with a space, so only the scheme is compared.
  await expect(page.locator('.note-text')).toContainText(/javascript/i)
  await expect(page.getByText(`Tags: ${IMG}`.toLowerCase(), { exact: false })).toBeVisible()
  await expect(page.getByRole('link', { name: OK_URL })).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.locator('main a[href^="javascript" i]')).toHaveCount(0)
  await expectInert(page)
})

test('E2E-018 a script address in the URL field of an edit is refused and the note is unchanged', async ({ page }) => {
  await captureHostileNote(page)

  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('URLs', { exact: true }).fill(JS_URL)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  await expectInert(page)

  await page.reload()
  await expect(page.getByRole('link', { name: OK_URL })).toBeVisible()
  // Only the note's URL list is checked: the OCR text of hostile.png may itself read exactly JS_URL.
  const urls = page.getByRole('list', { name: 'URLs', exact: true }).getByRole('listitem')
  await expect(urls).toHaveCount(1)
  await expect(urls).toHaveText(OK_URL)
})

test('E2E-018 note text, search results, related and backlinks, the repeated hint and the graph show hostile text as text', async ({ page }) => {
  await captureHostileNote(page)
  const body = `${IMG} ${SCRIPT} ${JS_URL}`

  // A second note with a hostile body, tag and title, linked to the first.
  await page.goto('/#/inbox')
  await upload(page, blankScreenshot())
  await page.getByLabel('Title', { exact: true }).fill(`${IMG} second`)
  await page.getByLabel('Text', { exact: true }).fill(body)
  await page.getByLabel('Tags', { exact: true }).fill(IMG)
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: `${IMG} second`, exact: true })).toBeVisible()
  await expect(page.locator('.note-text')).toHaveText(body)
  await expectInert(page)

  const related = page.getByRole('region', { name: 'Related' })
  await expect(related.getByRole('link', { name: IMG, exact: true })).toBeVisible()
  await related.getByRole('button', { name: `Add link to ${IMG}` }).click()
  const linked = page.getByRole('region', { name: 'Links and backlinks' })
  await expect(linked.getByRole('link', { name: IMG, exact: true })).toBeVisible()
  await expectInert(page)
  await page.getByRole('navigation').getByRole('link', { name: 'Notes' }).click()
  await openNote(page, IMG)
  await expect(page.getByRole('region', { name: 'Links and backlinks' })).toContainText(`linked from ${IMG} second`)
  await expectInert(page)

  // Search results, with the matched word marked.
  await page.getByRole('searchbox').fill('onerror')
  await expect(page.getByRole('list', { name: 'Notes' }).getByRole('link')).toHaveCount(2)
  await expect(page.getByRole('list', { name: 'Notes' }).locator('mark').first()).toContainText('onerror')
  await expectInert(page)

  // The repeated-idea hint, which names the first note by its title.
  await page.goto('/#/inbox')
  await upload(page, await hostile(page))
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(/javascript/i, OCR_WAIT)
  await page.getByLabel('Title', { exact: true }).fill(IMG)
  const hint = page.getByText(/You may already have this/)
  await expect(hint).toContainText(`You may already have this: ${IMG}`)
  await expect(hint.getByRole('link')).toHaveAttribute('href', /^#\/notes\/[0-9a-f-]{36}$/)
  await expectInert(page)

  // The graph: the list names every note by its label; the canvas paints the same labels as text.
  await page.getByRole('link', { name: 'Graph', exact: true }).click()
  const nodes = page.getByRole('list', { name: 'Notes in the graph' })
  await expect(nodes.getByRole('button', { name: new RegExp(`^${escapeRegExp(IMG)} · 1 link$`) })).toBeVisible()
  await expect(page.getByRole('img', { name: /Graph of 2 notes and 1 link/ }).locator('canvas').first()).toBeAttached()
  await expectInert(page)
})

test('E2E-018 a claim, the goal, a custom rules file name and its reason are text; a script address in the reason is not a link', async ({ page }) => {
  await captureHostileNote(page)

  await page.getByRole('button', { name: 'Worth watching?' }).click()
  await page.getByLabel('Goal', { exact: true }).fill(IMG)
  await page.getByLabel('Reference URL', { exact: true }).fill(OK_URL)
  await page.getByLabel('What it supports', { exact: true }).fill(SCRIPT)
  await page.getByRole('button', { name: 'Add claim' }).click()
  await page.getByLabel('Claim 1 text', { exact: true }).fill(IMG)
  await page.getByLabel('Claim 1 timestamp', { exact: true }).fill('00:05')
  await page.getByLabel('Load rules file').setInputFiles(HOSTILE_RULES)
  await page.getByRole('button', { name: 'Classify' }).click()

  await expect(page.getByText(`Using custom rules from ${HOSTILE_RULES.name} (this tab only)`)).toBeVisible()
  const verdict = page.getByRole('region', { name: 'Verdict' })
  await expect(verdict).toContainText(`${IMG} ${SCRIPT} ${JS_URL} for "${IMG}", see ${OK_URL}, it supports ${SCRIPT}`)
  await expect(verdict.getByRole('link')).toHaveCount(1)
  await expect(verdict.getByRole('link')).toHaveAttribute('href', OK_URL)
  await expect(verdict).toContainText(`Goal: ${IMG}`)
  await expect(page.getByRole('region', { name: 'Claim support' })).toContainText(`${IMG} · 00:05`)
  await expect(page.getByRole('region', { name: 'Claim support' })).toContainText('unverified')
  await expectInert(page)
})

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
