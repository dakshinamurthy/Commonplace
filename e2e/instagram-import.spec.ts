import { strToU8, zipSync } from 'fflate'
import { fakeCollections, fakeSaved, savedItem } from '../src/capture/instagram/fakeExport'
import { expect, type Page, test } from './fixtures/test'

// Saved on Instagram (instagram-import test plan E2E-01 to E2E-05) against the real store. The
// exports are fake and built here; nothing reaches Instagram.
const MARCH_4 = 1772582400
const ITEMS = [savedItem('slowfoodsunday', 'reel/CxA1', MARCH_4), savedItem('typeandgrid', 'p/CxB2', MARCH_4)]
const DIALOG = 'Import saved items from Instagram'

function exportZip(items: unknown[], name = 'instagram-export.zip') {
  const buffer = Buffer.from(zipSync({
    'your_instagram_activity/saved/saved_posts.json': strToU8(JSON.stringify(fakeSaved(items))),
    'your_instagram_activity/saved/saved_collections.json': strToU8(JSON.stringify(fakeCollections({ Recipes: ['reel/CxA1'] }))),
  }))
  return { name, mimeType: 'application/zip', buffer }
}

async function importFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Saved on Instagram/ }).click()
  const dialog = page.getByRole('dialog', { name: DIALOG })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Instagram export').setInputFiles(file)
}

const row = (page: Page, title: string) => page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: title })

test('E2E-01 an export becomes drafts with fallback titles, tags and a read-only category', async ({ page }) => {
  await page.goto('/#/you')
  await importFile(page, exportZip(ITEMS))
  await expect(page.getByRole('status').filter({ hasText: '2 added, 0 already here' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('dialog', { name: DIALOG })).toBeHidden()

  await row(page, '＠slowfoodsunday · reel · saved 4 Mar').getByRole('button').click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('＠slowfoodsunday · reel · saved 4 Mar')
  await expect(page.getByLabel('Tags', { exact: true })).toHaveValue('slowfoodsunday, recipes')
  await expect(page.getByText('Category: recipes')).toBeVisible()
  await expect(page.getByText("The caption isn't available from Instagram; add your own notes.")).toBeVisible()
  await expect(row(page, '＠typeandgrid · post · saved 4 Mar')).toBeVisible()
})

test('E2E-02 importing the same export again adds nothing', async ({ page }) => {
  await page.goto('/#/you')
  await importFile(page, exportZip(ITEMS))
  await expect(page.getByRole('status').filter({ hasText: '2 added' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await importFile(page, exportZip(ITEMS))
  await expect(page.getByRole('status').filter({ hasText: '0 added, 2 already here' })).toBeVisible()
})

test('E2E-03 a file that is not an Instagram export is refused and adds nothing', async ({ page }) => {
  await page.goto('/#/you')
  const photos = { name: 'holiday-photos.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ 'beach.jpg': new Uint8Array([1, 2]) })) }
  await importFile(page, photos)
  await expect(page.getByRole('alert')).toHaveText("This isn't an Instagram export. holiday-photos.zip has no saved_posts.json.")
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem')).toHaveCount(0)
})

test('E2E-04 keeping an imported draft keeps its tags and category through a tag edit', async ({ page }) => {
  await page.goto('/#/you')
  await importFile(page, exportZip(ITEMS.slice(0, 1)))
  await page.getByRole('button', { name: 'Done' }).click()
  await row(page, '＠slowfoodsunday').getByRole('button').click()
  await page.getByRole('button', { name: 'Keep' }).click()

  await expect(page.getByRole('heading', { name: '＠slowfoodsunday · reel · saved 4 Mar' })).toBeVisible()
  const tags = page.getByRole('list', { name: 'Tags' })
  await expect(tags.getByRole('listitem')).toHaveText(['slowfoodsunday', 'recipes'])
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await page.getByLabel('Tags', { exact: true }).fill('dinner, category:hacked')
  await page.keyboard.press('Enter')
  await expect(tags.getByRole('listitem')).toHaveText(['dinner'])
  await page.reload()
  await expect(page.getByRole('definition').filter({ hasText: /^recipes$/ })).toBeVisible()
})

test('E2E-05 rows with links that are not Instagram posts are counted, the rest import', async ({ page }) => {
  await page.goto('/#/you')
  await importFile(page, exportZip([...ITEMS, savedItem('someone', 'stories/someone/1', MARCH_4)]))
  await expect(page.getByRole('status').filter({ hasText: '2 added, 0 already here, 1 not readable' })).toBeVisible()
})
