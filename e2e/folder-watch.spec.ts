import { blankPng } from './fixtures/images'
import { expect, type Page, test } from './fixtures/test'
import { textScreenshot } from './fixtures/textImage'

// Folder watch (`.sdlc/folder-watch/progress.yaml`, DoD-1 to DoD-4). A test cannot click through
// the browser's real folder picker, so the picker here returns a folder in the page's private file
// system (OPFS): a real directory handle the app stores and reads like any other. The browser's
// permission answers are scripted, so asking for permission can be tested too.
// Each test gets its own folder name: the store keeps the record of read files on purpose, even
// through the Delete all that empties it before each test, so a shared name would be read already.
let FOLDER = ''
const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='

// `parent` names a folder the picker's folder sits in, so a test can pick another folder of the same name.
type Browser = { picks: number; asked: number; permission: string; grant: string; parent: string }

test.beforeEach(async ({ page }) => {
  FOLDER = `Inbox notes ${crypto.randomUUID().slice(0, 8)}`
  await page.addInitScript((folder) => {
    const state = { picks: 0, asked: 0, permission: 'granted', grant: 'granted', parent: '' }
    Object.assign(window, { folderTest: state })
    Object.assign(window, {
      showDirectoryPicker: async () => {
        state.picks += 1
        const root = await navigator.storage.getDirectory()
        const parent = state.parent ? await root.getDirectoryHandle(state.parent, { create: true }) : root
        return parent.getDirectoryHandle(folder, { create: true })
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

async function putFile(page: Page, name: string, base64: string, parent = ''): Promise<void> {
  await page.evaluate(
    async ({ folder, name, base64, parent }) => {
      const root = await navigator.storage.getDirectory()
      const directory = await (parent ? await root.getDirectoryHandle(parent, { create: true }) : root).getDirectoryHandle(folder, { create: true })
      const writable = await (await directory.getFileHandle(name, { create: true })).createWritable()
      await writable.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
      await writable.close()
    },
    { folder: FOLDER, name, base64, parent },
  )
}

const text = (value: string) => Buffer.from(value).toString('base64')
const browser = (page: Page) => page.evaluate(() => (window as unknown as { folderTest: Browser }).folderTest)
const setBrowser = (page: Page, change: Partial<Browser>) => page.evaluate((c) => Object.assign((window as unknown as { folderTest: Browser }).folderTest, c), change)

// + → Folder: the only way to add the folder Sync reads.
async function addFolder(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Folder' }).click()
}

async function sync(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sync folder' }).click()
  await expect(page.getByRole('button', { name: 'Sync folder' })).toHaveAttribute('aria-busy', 'false')
}

test('A folder added with + → Folder is read on Sync: markdown becomes an unread note, an image an inbox draft like an upload, and it never reads a file twice', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'reading.md', text('# Reading list\n- https://duckdb.org/docs/\n'))
  await putFile(page, 'shot.png', PNG_1x1)
  await putFile(page, 'ignore.txt', text('not a note'))
  const list = page.getByRole('list', { name: 'You' })

  // DoD-1: Sync is off until a folder is added with + → Folder, and adding one reads nothing yet.
  await expect(page.getByRole('button', { name: 'Sync folder' })).toBeDisabled()
  await addFolder(page)
  await expect(page.getByRole('status')).toHaveText(`Watching ${FOLDER}. Click Sync to read it.`)
  await expect(list.getByRole('listitem')).toHaveCount(0)

  // DoD-3: Sync reads it.
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 2 new items from ${FOLDER}.`)
  await expect(list.getByRole('listitem').filter({ hasText: 'Reading list' }).getByRole('img', { name: 'Unread' })).toBeVisible()
  // The image takes the upload's path: a screenshot draft in the inbox, its text read by OCR.
  await expect(page.getByRole('button', { name: 'Drafts (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Drafts (1)' }).click()
  await list.getByRole('button', { name: 'Untitled screenshot' }).click()
  await expect(page.getByRole('img', { name: 'Uploaded screenshot' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible()
  await expect(page.getByText('The text could not be read.')).toBeVisible() // OCR ran; a 1×1 image has no text
  // TC-016 (R-006): with no text there is nothing to classify, so it is Not classified with Retry.
  await expect(page.getByRole('alert').filter({ hasText: /^Not classified/ })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^All/ }).click()
  await expect(page.getByRole('navigation').getByRole('link', { name: /^You/ })).toHaveText('You (1)') // opening the draft marked it read, as with an upload

  // DoD-4: the same files are not read again, and only a new one is.
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${FOLDER}.`)
  await putFile(page, 'later.md', text('Written later'))
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)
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
  await addFolder(page)
  await putFile(page, 'new.md', text('# After a while'))
  await setBrowser(page, { permission: 'prompt', grant: 'denied' })

  // DoD-2: asked, refused, and nothing is read.
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText('Commonplace needs your permission to read the folder.')
  expect((await browser(page)).asked).toBe(1)

  await setBrowser(page, { grant: 'granted' })
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)
  expect(await browser(page)).toMatchObject({ asked: 2, picks: 1 })
})

test('a file that cannot become a note is named, and is tried again on the next Sync', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'fake.png', text('not an image'))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText(`Nothing new in ${FOLDER}. Not read: fake.png: File must be a PNG, JPEG or WebP under 10 MB`)
  await sync(page)
  await expect(page.getByRole('alert')).toContainText('fake.png')
})

test('a browser that cannot open folders says so', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'))
  await page.goto('/#/you')
  await addFolder(page)
  await expect(page.getByRole('alert')).toHaveText('This browser cannot open folders. Use Chrome or Edge.')
  await expect(page.getByRole('button', { name: 'Sync folder' })).toBeDisabled()
})

test('after a refusal, Choose another folder opens the picker and reads that folder', async ({ page }) => {
  await page.goto('/#/you')
  await addFolder(page)
  await setBrowser(page, { permission: 'prompt', grant: 'denied' })
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText('Commonplace needs your permission to read the folder.')

  await putFile(page, 'other.md', text('# From the other folder'))
  await setBrowser(page, { permission: 'granted' }) // a newly picked folder comes with access
  await page.getByRole('button', { name: 'Choose another folder' }).click()
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)
  expect((await browser(page)).picks).toBe(2)
})

test('two folders with the same name are two folders: each one is read', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'same.md', text('# Same name, first folder'))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)

  // Choosing a different folder of the same name gives it its own id, so its file is read too.
  await putFile(page, 'same.md', text('# Same name, second folder'), 'elsewhere')
  await setBrowser(page, { permission: 'prompt', grant: 'denied' })
  await sync(page)
  await setBrowser(page, { permission: 'granted', parent: 'elsewhere' })
  await page.getByRole('button', { name: 'Choose another folder' }).click()
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)
})

// 2026-12-07 feedback: adding the watched folder again used to give it a new id, so Sync read
// every file in it again.
test('adding the folder already watched says so, and Sync does not read its files again', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'once.md', text('# Read once'))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 1 new item from ${FOLDER}.`)

  await addFolder(page)
  await expect(page.getByRole('alert')).toHaveText('Folder already added to watchlist.')
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${FOLDER}.`)
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem')).toHaveCount(1)
})

test('a file too large to read is named, and the files after it are still read', async ({ page }) => {
  await page.goto('/#/you')
  await putFile(page, 'a-huge.md', text('x'.repeat(1024 * 1024 + 1)))
  await putFile(page, 'b-small.md', text('# Small'))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('alert')).toHaveText(`Added 1 new item from ${FOLDER}. Not read: a-huge.md: Markdown files over 1 MB are not read.`)
  await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'Small' })).toBeVisible()
})

test('cancelling the folder picker adds no folder and says so', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showDirectoryPicker: () => Promise.reject(new DOMException('The user aborted a request.', 'AbortError')) })
  })
  await page.goto('/#/you')
  await addFolder(page)
  await expect(page.getByRole('status')).toHaveText('No folder chosen.')
  await expect(page.getByRole('button', { name: 'Sync folder' })).toBeDisabled()
})

test('a digest file puts one link draft per article in the inbox, with its title, why, text and tags from the digest', async ({ page }) => {
  await page.goto('/#/you')
  const digest = ['---', 'commonplace: digest', '---', '# Tech Digest', '- [ ] [Cursor 2.1 changelog](https://cursor.com/changelog/2-1) — plan mode and background agents', '  tags: cursor, ai-coding', '  text: Cursor 2.1 adds plan mode.', '- [Context engineering](https://www.langchain.com/blog/context-engineering)'].join('\n')
  await putFile(page, 'tech-digest-2026-12-04.md', text(digest))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 2 new items from ${FOLDER}.`)
  await page.getByRole('button', { name: 'Drafts (2)' }).click()
  const list = page.getByRole('list', { name: 'You' })
  await list.getByRole('button', { name: 'Cursor 2.1 changelog' }).click()
  await expect(page.getByLabel('Title')).toHaveValue('Cursor 2.1 changelog')
  await expect(page.getByLabel('Text')).toHaveValue('plan mode and background agents\n\nCursor 2.1 adds plan mode.')
  await expect(page.getByLabel('Tags')).toHaveValue('cursor, ai-coding')
})

// E2E-009 (TC-021, R-002, R-009, R-012, D-5, D-17): Sync says "Added 4…" at once, then names each
// ignored file and why. An ignored file stays in its folder and the next Sync does not read it again.
test('Sync of four images names each ignored file, leaves it in the folder, and never reads it again', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/#/you')
  const image = async (name: string, lines: string[]) => (await textScreenshot(page, name, lines)).buffer.toString('base64')
  await putFile(page, 'a.png', await image('a.png', ['Alpha', 'FAKEHOLD']))
  await putFile(page, 'b.png', await image('b.png', ['FAKERECIPE', 'Open my saved jobs', 'FAKEHOLD']))
  await putFile(page, 'blank.png', Buffer.from(blankPng(400, 300)).toString('base64'))
  await putFile(page, 'odd.png', await image('odd.png', ['FAKEUNSAFE', 'Beta', 'FAKEHOLD']))
  await addFolder(page)
  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Added 4 new items from ${FOLDER}.`)

  // OCR reads one image at a time, and any text image may reach the classifier first. Each holds
  // its answer 10 s (FAKEHOLD), longer than one OCR, so whichever goes first keeps the next waiting.
  await page.getByRole('button', { name: /^Drafts/ }).click()
  const list = page.getByRole('list', { name: 'You' })
  await expect(list.getByText('Classifying…')).toHaveCount(1, { timeout: 60_000 })
  await expect(list.getByText('Waiting to classify…').first()).toBeVisible({ timeout: 60_000 })

  const alert = page.getByRole('alert').filter({ hasText: 'Ignored:' })
  await expect(alert).toContainText('blank.png: no text found', { timeout: 60_000 })
  await expect(alert).toContainText('odd.png: looks unsafe', { timeout: 60_000 })
  await expect(list.getByRole('listitem').filter({ hasText: '· Content' })).toBeVisible({ timeout: 60_000 })
  await expect(list.getByRole('listitem').filter({ hasText: '· Recipe' })).toBeVisible()

  await sync(page)
  await expect(page.getByRole('status')).toHaveText(`Nothing new in ${FOLDER}.`)
  const sizes = await page.evaluate(async (folder) => {
    const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)
    const files = ['a.png', 'b.png', 'blank.png', 'odd.png'].map(async (name) => (await (await directory.getFileHandle(name)).getFile()).size)
    return Promise.all(files)
  }, FOLDER)
  expect(sizes.every((size) => size > 0)).toBe(true)
})

// E2E-011 step 2 (R-101, D-12; TC-024): both images' runs sleep past the queue's 30 s limit
// (FAKESLEEP), so whichever OCR reads first holds the queue and the other is certainly seen waiting. FAKEHOLD's
// 10 s was shorter than two OCR reads can take. Keep on the waiting one cancels its job and keeps a
// note with no classification.
test('Keep on a draft still waiting to classify keeps a note with no Classified as line', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/#/you')
  const image = async (name: string, lines: string[]) => (await textScreenshot(page, name, lines)).buffer.toString('base64')
  await putFile(page, 'first.png', await image('first.png', ['FAKESLEEP', 'First']))
  await putFile(page, 'second.png', await image('second.png', ['FAKESLEEP', 'Second']))
  await addFolder(page)
  await sync(page)

  await page.getByRole('button', { name: /^Drafts/ }).click()
  const list = page.getByRole('list', { name: 'You' })
  const waiting = list.getByRole('listitem').filter({ hasText: 'Waiting to classify…' })
  await expect(waiting).toHaveCount(1, { timeout: 60_000 })
  // A row opens through its button, named for the draft.
  await waiting.getByRole('button').first().click()
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await expect(page).toHaveURL(/#\/notes\/[0-9a-f-]{36}$/)
  await expect(page.getByText(/Classified as/)).toHaveCount(0)
})
