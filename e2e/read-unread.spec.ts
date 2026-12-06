import { noteScreenshot } from './fixtures/textImage'
import { expect, test } from './fixtures/test'
import { upload } from './fixtures/upload'

// Read and unread (`.sdlc/read-unread/progress.yaml`, DoD-2 to DoD-5) in the browser, against the
// real store: opening a note marks it read, the note page marks it unread again, the list and tab
// show it, and it lasts through a reload. Opening any item reads it, so a draft the user adds
// is read as it opens for review; DoD-1 (new items start unread) is in server/store/read.test.ts.
test('read and unread: opening reads, the note page marks it unread, and the flag lasts', async ({ page }) => {
  const you = page.getByRole('navigation').getByRole('link', { name: /^You/ })
  const list = page.getByRole('list', { name: 'You' })
  const row = list.getByRole('listitem').filter({ hasText: 'Read me' })

  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill('Read me')
  await page.getByRole('button', { name: 'Keep' }).click()

  // DoD-2: the kept note opens, and opening it marks it read once the store has it.
  await expect(page.getByRole('heading', { name: 'Read me', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark unread' })).toBeVisible()
  await expect(you).toHaveText('You')
  await expect(row.getByRole('img', { name: 'Unread' })).toHaveCount(0)

  // DoD-3, DoD-4: marked unread from the note page, the list and tab show it at once.
  await page.getByRole('button', { name: 'Mark unread' }).click()
  await expect(page.getByRole('button', { name: 'Mark read' })).toBeVisible()
  await expect(row.getByRole('img', { name: 'Unread' })).toBeVisible()
  await expect(you).toHaveText('You (1)')
  await page.getByRole('button', { name: /^Unread/ }).click()
  await expect(list.getByRole('listitem')).toHaveCount(1)

  // DoD-5: it lasts through a reload. Opening the note again reads it again (DoD-2).
  await page.goto('/#/you')
  await page.reload()
  await expect(row.getByRole('img', { name: 'Unread' })).toBeVisible()
  await expect(you).toHaveText('You (1)')
  await row.getByRole('link').click()
  await expect(page.getByRole('button', { name: 'Mark unread' })).toBeVisible()
  await expect(you).toHaveText('You')
})
