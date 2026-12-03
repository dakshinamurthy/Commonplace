import { expect, type Page, test } from './fixtures/test'

// Folder watch (`.sdlc/folder-watch/progress.yaml`, DoD-1 to DoD-4). A test cannot click through
// the browser's real folder picker, so the picker here returns a folder in the page's private file
// system (OPFS): a real directory handle the app stores and reads like any other. The browser's
// permission answers are scripted, so asking for permission can be tested too.
// Each test gets its own folder name: the store keeps the record of read files on purpose, even
// through the Delete all that empties it before each test, so a shared name would be read already.
let FOLDER = ''
const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='

type Browser = { picks: number; asked: number; permission: string; grant: string }

test.beforeEach(async ({ page }) => {
  FOLDER = `Inbox notes ${crypto.randomUUID().slice(0, 8)}`
  await page.addInitScript((folder) => {
    const state = { picks: 0, asked: 0, permission: 'granted', grant: 'granted' }
    Object.assign(window, { folderTest: state })
    Object.assign(window, {
      showDirectoryPicker: async () => {
        state.picks += 1
        return (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })
      },
    })
    Object.assign(FileSystemHandle.prototype, {
      queryPermission: async () => state.permission,
      requestPermission: async () => {
        state.asked += 1
        state.permission = state.grant
        return state.permission
      },
    })
  }, FOLDER)
})

async function putFile(page: Page, name: string, base64: string): Promise<void> {
  await page.evaluate(
    async ({ folder, name, base64 }) => {
      const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })
      const writable = await (await directory.getFileHandle(name, { create: true })).createWritable()
      await writable.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
      await writable.close()
    },
    { folder: FOLDER, name, base64 },
  )
}

const text = (value: string) => Buffer.from(value).toString('base64')
const browser = (page: Page) => page.evaluate(() => (window as unknown as { folderTest: Browser }).folderTest)
const setBrowser = (page: Page, change: Partial<Browser>) => page.evaluate((c) => Object.assign((window as unknown as { folderTest: Browser }).folderTest, c), change)

async function sync(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('button', { name: 'Sync folder' })).toBeEnabled()
}

test('Sync asks for a folder once, reads its new files into unread notes, and never reads a file twice', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'reading.md', text('# Reading list\n- https://duckdb.org/docs/\n'))
  await putFile(page, 'shot.png', PNG_1x1)
  await putFile(page, 'ignore.txt', text('not a note'))
  const list = page.getByRole('list', { name: 'You' })

  // DoD-1, DoD-3: no folder yet, so Sync asks for one, then reads it.
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 2 new notes from ${FOLDER}.`)
  await expect(list.getByRole('listitem').filter({ hasText: 'Reading list' }).getByRole('img', { name: 'Unread' })).toBeVisible()
  await expect(list.getByRole('listitem').filter({ hasText: 'shot.png' })).toBeVisible()
  await expect(page.getByRole('navigation').getByRole('link', { name: /^You/ })).toHaveText('You (2)')

  // DoD-4: the same files are not read again, and only a new one is.
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${FOLDER}.`)
  await putFile(page, 'later.md', text('Written later'))
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new note from ${FOLDER}.`)
  await expect(list.getByRole('listitem').filter({ hasText: 'later' })).toBeVisible()

  // The folder and what was read both last through a reload: no new picker, nothing read twice.
  await page.reload()
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${FOLDER}.`)
  expect((await browser(page)).picks).toBe(0) // counted since the reload: the stored folder was used
  await expect(list.getByRole('listitem')).toHaveCount(3)
})

test('when the browser no longer lets the app read the folder, Sync asks for permission', async ({ page }) => {
  await page.goto('/#/you')
  await sync(page) // chooses the folder
  await putFile(page, 'new.md', text('# After a while'))
  await setBrowser(page, { permission: 'prompt', grant: 'denied' })

  // DoD-2: asked, refused, and nothing is read.
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText('Commonplace needs your permission to read the folder.')
  expect((await browser(page)).asked).toBe(1)

  await setBrowser(page, { grant: 'granted' })
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new note from ${FOLDER}.`)
  expect(await browser(page)).toMatchObject({ asked: 2, picks: 1 })
})

test('a file that cannot become a note is named, and is tried again on the next Sync', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'fake.png', text('not an image'))
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText(`Nothing new in ${FOLDER}. Not read: fake.png: File must be a PNG, JPEG or WebP under 10 MB`)
  await sync(page)
  await expect(page.getByRole('alert')).toContainText('fake.png')
})

test('a browser that cannot open folders says so', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'))
  await page.goto('/#/you')
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText('This browser cannot open folders. Use Chrome or Edge.')
})
