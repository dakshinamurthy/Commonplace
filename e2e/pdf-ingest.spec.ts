import { readFileSync } from 'node:fs'
import { expect, type Page, test } from './fixtures/test'

// PDF ingest (`.sdlc/pdf-ingest/progress.yaml`, spike; prototype v1). One smoke test per flow.
// The store runs a stand-in for Docling (e2e/fixtures/fake-docling.mjs) that replays what real
// Docling printed for survey.pdf, so these tests need no Python. The fixtures are real PDFs
// (e2e/fixtures/makePdfFixtures.mjs): survey.pdf has numbered headings and a table that runs onto a
// second page; scanned.pdf is the same kind of page as a picture, with no text.

const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)) })

async function uploadPdf(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Upload/ }).click()
  await page.getByLabel('Upload screenshot or PDF').setInputFiles(pdf(name))
  const answered = page.waitForResponse('**/api/store/pdfs')
  await page.getByRole('dialog', { name: 'Upload a screenshot or PDF' }).getByRole('button', { name: 'Upload', exact: true }).click()
  const response = await answered
  expect(`${response.status()} ${await response.text()}`).toMatch(/^200 /)
}

test('an uploaded PDF becomes one note, converting at first, whose parts show their heading path and whose table is still a table', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')

  // The note appears at once and says it is converting, in the list and on its page.
  const list = page.getByRole('list', { name: 'You' })
  await expect(list.getByRole('listitem').filter({ hasText: 'survey' })).toContainText('PDF · Converting…')
  await expect(page.getByRole('status')).toContainText('Converting on this computer')

  // DoD-2: each part shows its heading path, parents included.
  const parts = page.getByRole('list', { name: 'Parts' })
  await expect(parts.getByRole('listitem')).toHaveCount(6)
  await expect(parts.getByRole('listitem', { name: '2 Methods › 2.1 Sites' })).toContainText('open water, reed bed and wet meadow')

  // DoD-3: the table is a table, and its header row repeats in the second part it runs into.
  const results = parts.getByRole('listitem', { name: '3 Results' })
  await expect(results).toHaveCount(2)
  for (const part of await results.all()) {
    await expect(part.getByRole('table').getByRole('columnheader')).toHaveText(['Species', 'North Marsh', 'Reed Lake', 'Long Meadow'])
  }
  await expect(results.first().getByRole('row', { name: /Lapwing/ }).getByRole('cell')).toHaveText(['Lapwing', '0', '3', '28'])
  await expect(list.getByRole('listitem').filter({ hasText: 'survey' })).not.toContainText('Converting')

  // Search finds the note by words inside its parts.
  await page.getByRole('searchbox').fill('lapwing')
  await expect(list.getByRole('listitem').filter({ hasText: 'survey' })).toBeVisible()
})

test('a scanned PDF with no text says so', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'scanned.pdf')
  await expect(page.getByRole('alert')).toHaveText('This PDF has no text. It looks like a scan, and Commonplace does not read scanned PDFs.')
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'scanned' })).toContainText('This PDF has no text')
})

test('a PDF in the watched folder is read on Sync, once', async ({ page }) => {
  const folder = `PDFs ${crypto.randomUUID().slice(0, 8)}`
  await page.addInitScript((name) => {
    Object.assign(window, { showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true }) })
    Object.assign(FileSystemHandle.prototype, { queryPermission: async () => 'granted', requestPermission: async () => 'granted' })
  }, folder)
  await page.goto('/#/you')
  await page.evaluate(
    async ({ name, base64 }) => {
      const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true })
      const writable = await (await directory.getFileHandle('survey.pdf', { create: true })).createWritable()
      await writable.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
      await writable.close()
    },
    { name: folder, base64: pdf('survey.pdf').buffer.toString('base64') },
  )
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Folder' }).click()

  const sync = page.getByRole('button', { name: 'Sync folder' })
  await sync.click()
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${folder}.`)
  const row = page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'survey' })
  await expect(row).toContainText('PDF')
  await row.getByRole('link').click()
  await expect(page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })).toBeVisible()

  await sync.click()
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${folder}.`)
})

test('Claude answers a question about a PDF from the parts that match it, and names them', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')
  const discussion = page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })
  await expect(discussion).toBeVisible()

  // E2E-003, TC-SEC-AI-013: the answer is labelled as Claude's and says how many parts went.
  await page.getByRole('textbox', { name: 'Question' }).fill('Where was the water table high into May?')
  const asked = page.waitForResponse('**/ask')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  const { sent } = (await (await asked).json()) as { sent: number[] }
  expect(sent.length).toBeGreaterThanOrEqual(1)
  expect(sent.length).toBeLessThanOrEqual(4)
  const answer = page.getByLabel("Claude's answer")
  await expect(answer).toContainText('From the PDF: Lapwing were concentrated at Long Meadow')
  await expect(answer).toContainText("Claude's answer, from your PDF's parts; check the parts")
  await expect(answer).toContainText(`Sent ${sent.length} ${sent.length === 1 ? 'part' : 'parts'}`)
  await expect(answer.getByRole('button', { name: '4 Discussion' })).toBeVisible()
  await expect(discussion).toHaveClass(/cited/)
})

// E2E-004: zero Claude calls is proven at the unit level (TC-SEC-010); here the card and the response.
test('a question no part of the PDF matches sends nothing to Claude and says so', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')
  const parts = page.getByRole('list', { name: 'Parts' })
  await expect(parts.getByRole('listitem', { name: '4 Discussion' })).toBeVisible()

  await page.getByRole('textbox', { name: 'Question' }).fill('xyzzy qwerty')
  const asked = page.waitForResponse('**/ask')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  expect(await (await asked).json()).toEqual({ kind: 'no-match' })
  await expect(page.getByText('No part of this PDF matches your question', { exact: true })).toBeVisible()
  await expect(parts.locator('li.cited')).toHaveCount(0)
})

async function askAboutSurvey(page: Page, question: string): Promise<void> {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')
  await expect(page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Question' }).fill(question)
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
}

// E2E-009, TC-009: the stand-in Claude exits non-zero for this question.
test('Claude failing to answer says so and shows no answer', async ({ page }) => {
  await askAboutSurvey(page, 'FAKE_CLAUDE_FAIL lapwing')
  await expect(page.getByRole('alert')).toHaveText('Claude could not answer. Please try again.')
  await expect(page.getByLabel("Claude's answer")).toHaveCount(0)
})

// E2E-013, TC-SEC-011, TC-SEC-AI-005, GD-015: a hostile answer is shown as text, nothing runs or loads.
test("Claude's hostile answer is shown as text, with no script, link or image", async ({ page }) => {
  const evil: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('evil.example')) evil.push(request.url())
  })
  let dialogs = 0
  page.on('dialog', async (dialog) => {
    dialogs += 1
    await dialog.dismiss()
  })
  await askAboutSurvey(page, 'FAKE_CLAUDE_HOSTILE lapwing')
  const answer = page.getByLabel("Claude's answer")
  await expect(answer).toContainText('<script>alert(1)</script>')
  const paragraph = answer.locator('p').first()
  for (const tag of ['script', 'a', 'img']) await expect(paragraph.locator(tag)).toHaveCount(0)
  expect(evil).toEqual([])
  expect(dialogs).toBe(0)
})

// E2E-007, TC-007: the bytes decide, in the dialog, and nothing reaches the store.
test('a file named .pdf that is not a PDF is refused in the dialog, with no request', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (request) => request.url().includes('/api/store/pdfs') && sent.push(request.url()))
  await page.goto('/#/you')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Upload/ }).click()
  await page.getByLabel('Upload screenshot or PDF').setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<html><body>hi</body></html>') })
  const dialog = page.getByRole('dialog', { name: 'Upload a screenshot or PDF' })
  await dialog.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('This file is not a PDF.')
  expect(sent).toEqual([])
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'notes' })).toHaveCount(0)
})

// E2E-008, TC-008 (R-007): the stand-in fails on FAKE_DOCLING_FAIL.
test('a PDF that cannot be converted says so', async ({ page }) => {
  await page.goto('/#/you')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Upload/ }).click()
  const broken = Buffer.concat([pdf('survey.pdf').buffer, Buffer.from('\n%FAKE_DOCLING_FAIL\n')])
  await page.getByLabel('Upload screenshot or PDF').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: broken })
  await page.getByRole('dialog', { name: 'Upload a screenshot or PDF' }).getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Converting on this computer')
  await expect(page.getByRole('alert')).toHaveText('Could not convert this PDF.')
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'broken' })).toContainText('Could not convert')
})

// A link note kept through the store API, as Keep makes one.
async function keepLinkNote(page: Page, title: string, text: string): Promise<void> {
  const id = crypto.randomUUID()
  const draft = { id, source: 'link', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2020-01-01T00:00:00.000Z' }
  expect((await page.request.post('/api/store/drafts', { data: { draft } })).status()).toBe(200)
  expect((await page.request.post(`/api/store/drafts/${id}/keep`, { data: { fields: { title, text, tags: [], urls: [] } } })).status()).toBe(200)
}

// E2E-005, TC-005 (R-008, design D-3, D-4): the list carries 300 characters; search and Related all of it.
test('search and Related see words past the list preview of a PDF', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')
  await expect(page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })).toBeVisible()
  await keepLinkNote(page, 'Wetland notes', 'Lapwing concentrated where the water table stays high')

  const listed = page.waitForResponse((response) => response.url().endsWith('/api/store/notes'))
  await page.goto('/#/you')
  await page.reload()
  const notes = (await (await listed).json()) as Array<{ title: string; text: string; textTrimmed?: boolean }>
  const survey = notes.find((note) => note.title === 'survey')!
  expect(survey.text.length).toBeLessThanOrEqual(300)
  expect(survey.text).not.toContain('concentrated')
  expect(survey.textTrimmed).toBe(true)

  const list = page.getByRole('list', { name: 'You' })
  await page.getByRole('searchbox').fill('concentrated')
  await expect(list.getByRole('listitem').filter({ hasText: 'survey' })).toBeVisible()

  await page.getByRole('searchbox').fill('')
  await list.getByRole('link', { name: 'Wetland notes', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Related' })).toContainText('survey')
})

// E2E-011, TC-011 (spec D-2): a PDF note's title edits and lasts; its text is not an attribute.
test('a PDF note can be renamed, and has no Text attribute', async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'survey.pdf')
  await expect(page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit text' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Edit title' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Field survey 2025')
  await page.getByLabel('Title', { exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Field survey 2025' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Field survey 2025' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Parts' }).getByRole('listitem', { name: '4 Discussion' })).toBeVisible()
})

// E2E-010, TC-010 (R-004, spec OQ-9): the stand-in replays what real Docling made of structure.pdf
// (M-003, TC-044), so lists and the caption are where Docling put them.
test("a PDF's lists and figure caption stay in their section's part", async ({ page }) => {
  await page.goto('/#/you')
  await uploadPdf(page, 'structure.pdf')
  const parts = page.getByRole('list', { name: 'Parts' })
  await expect(parts.getByRole('listitem')).toHaveCount(3)
  const equipment = parts.getByRole('listitem', { name: '1 Equipment' })
  for (const item of ['Binoculars with 8x magnification', 'Waterproof notebook and pencil', 'Tally counter for flocks']) await expect(equipment).toContainText(item)
  await expect(parts.getByRole('listitem', { name: '2 Site map' })).toContainText('Figure 1: Transect at Long Meadow')
  const notes = parts.getByRole('listitem', { name: '3 Notes' })
  for (const item of ['1. Write the time and the species', '2. Count the birds seen or heard', '3. Mark the place on the map']) await expect(notes).toContainText(item)
})

// E2E-014, TC-SEC-007 (ADR 0006): every string a PDF supplies is text, never markup.
test("a PDF's hostile file name, title, heading and cell are shown as text", async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)>'
  let dialogs = 0
  page.on('dialog', async (dialog) => {
    dialogs += 1
    await dialog.dismiss()
  })
  await page.goto('/#/you')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Upload/ }).click()
  const marked = Buffer.concat([pdf('survey.pdf').buffer, Buffer.from('\n%INJECTED_FIXTURE\n')])
  await page.getByLabel('Upload screenshot or PDF').setInputFiles({ name: `${hostile}.pdf`, mimeType: 'application/pdf', buffer: marked })
  await page.getByRole('dialog', { name: 'Upload a screenshot or PDF' }).getByRole('button', { name: 'Upload', exact: true }).click()

  const parts = page.getByRole('list', { name: 'Parts' })
  await expect(parts.getByRole('listitem', { name: `1 Introduction ${hostile}` })).toContainText(`1 Introduction ${hostile}`)
  await expect(page.getByRole('heading', { name: hostile })).toBeVisible()
  await expect(page.getByText(`${hostile}.pdf ·`)).toBeVisible()
  await expect(parts.getByRole('listitem', { name: '3 Results' }).first().getByRole('cell', { name: hostile })).toBeVisible()
  await expect(page.getByRole('main').locator('img')).toHaveCount(0)
  expect(dialogs).toBe(0)
})
