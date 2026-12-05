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

  await page.getByRole('textbox', { name: 'Question' }).fill('Where was the water table high into May?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  const answer = page.getByLabel("Claude's answer")
  await expect(answer).toContainText('From the PDF: Lapwing were concentrated at Long Meadow')
  await expect(answer.getByRole('button', { name: '4 Discussion' })).toBeVisible()
  await expect(discussion).toHaveClass(/cited/)
})
