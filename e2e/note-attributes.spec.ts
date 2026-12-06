import { noteScreenshot, textScreenshot } from './fixtures/textImage'
import { expect, type Page, test } from './fixtures/test'
import { upload } from './fixtures/upload'

async function keepScreenshotNote(page: Page, title: string): Promise<void> {
  await page.goto('/#/you')
  await upload(page, await noteScreenshot(page))
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Tags', { exact: true }).fill('ai-coding')
  await page.getByLabel('URLs', { exact: true }).fill('https://example.com/guide')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

// E2E-001 (R-001): the saved screenshot is a thumbnail; clicking it shows the full image.
test('E2E-001 a saved screenshot is a thumbnail that opens full size, and a link note has none', async ({ page }) => {
  await keepScreenshotNote(page, 'Thumbnail note')

  const thumb = page.getByRole('button', { name: 'Open the original screenshot' })
  const box = await thumb.boundingBox()
  expect(box?.width).toBeLessThanOrEqual(112)
  await thumb.click()
  const dialog = page.getByRole('dialog', { name: 'Original screenshot' })
  await expect(dialog.getByRole('img', { name: 'Original screenshot' })).toBeVisible()
  expect((await dialog.getByRole('img').boundingBox())?.width).toBeGreaterThan(112)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await page.route('**/api/page-meta?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: 'A link', summary: '' }) }))
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /URL/ }).click()
  await page.getByLabel('Link', { exact: true }).fill('https://example.com/post')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('A link')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByRole('heading', { name: 'A link', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open the original screenshot' })).toHaveCount(0)
})

// Edits one attribute in place: click its value, type, and save the way the field saves.
async function editAttribute(page: Page, name: 'Title' | 'Text' | 'Tags', value: string): Promise<void> {
  await page.getByRole('button', { name: `Edit ${name.toLowerCase()}` }).click()
  const box = page.getByLabel(name, { exact: true })
  await box.fill(value)
  await box.press(name === 'Text' ? 'Control+Enter' : 'Enter')
}

// E2E-002 (R-002, R-003): attributes, not a form; each edits in place and the change lasts.
test('E2E-002 title, text and tags edit in place beside their labels, and survive a reload', async ({ page }) => {
  await keepScreenshotNote(page, 'Attribute note')
  await expect(page.getByRole('heading', { name: 'Edit note' })).toHaveCount(0)
  await expect(page.getByRole('textbox')).toHaveCount(0) // no form fields (search is a searchbox)

  // Measured until the page settles: the note's thumbnail and attributes load after it opens, so
  // one early measurement can catch them mid-layout (CI run 47123521104).
  const besideItsLabel = async () => {
    const label = await page.getByRole('article').getByText('Title', { exact: true }).boundingBox()
    const value = await page.getByRole('button', { name: 'Edit title' }).boundingBox()
    return Boolean(label && value && label.x + label.width <= value.x && Math.abs(label.y - value.y) < 12)
  }
  await expect.poll(besideItsLabel, { message: 'the title pencil sits beside its label' }).toBe(true)

  await editAttribute(page, 'Title', 'Attribute note v2')
  await editAttribute(page, 'Text', 'Body\nwith two lines')
  await editAttribute(page, 'Tags', 'GPU, colab')

  // Escape cancels; an empty title is refused and nothing changes.
  await page.getByRole('button', { name: 'Edit title' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Thrown away')
  await page.getByLabel('Title', { exact: true }).press('Escape')
  await page.getByRole('button', { name: 'Edit title' }).click()
  await page.getByLabel('Title', { exact: true }).fill('   ')
  await page.getByLabel('Title', { exact: true }).press('Enter')
  await expect(page.getByRole('alert')).toHaveText('A note needs a title.')
  await page.getByLabel('Title', { exact: true }).press('Escape')

  // Moving focus away saves.
  await page.getByRole('button', { name: 'Edit text' }).click()
  await page.getByLabel('Text', { exact: true }).fill('Saved by clicking away')
  await page.getByRole('heading', { name: 'Attribute note v2' }).click()
  await expect(page.locator('.note-text')).toHaveText('Saved by clicking away')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Attribute note v2', exact: true })).toBeVisible()
  await expect(page.locator('.note-text')).toHaveText('Saved by clicking away')
  await expect(page.getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['gpu', 'colab'])
  await page.getByRole('searchbox').fill('v2')
  await expect(page.getByRole('list', { name: 'You' }).getByRole('link', { name: 'Attribute note v2' })).toBeVisible()
})

// E2E-003 (R-005): a link can still be added to a saved note, and a bad one is refused.
test('E2E-003 Add link adds a link card and refuses a script address', async ({ page }) => {
  await keepScreenshotNote(page, 'Links note')

  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('New link', { exact: true }).fill('javascript:alert(1)')
  await page.getByLabel('New link', { exact: true }).press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Each URL must start with http:// or https://.')
  await page.getByLabel('New link', { exact: true }).fill('https://example.com/added')
  await page.getByLabel('New link', { exact: true }).press('Enter')

  const links = page.getByRole('list', { name: 'URLs', exact: true }).getByRole('link')
  await expect(links).toHaveText(['https://example.com/guide', 'https://example.com/added'])
  await page.reload()
  await expect(links).toHaveText(['https://example.com/guide', 'https://example.com/added'])
})

// E2E-005 (R-004): every action on the note page is an icon with a name and a tooltip. The delete
// confirmation keeps its words on purpose, and + New is the app's own control, not the note's.
test('E2E-005 every action on the note page is an icon with a name and a tooltip', async ({ page }) => {
  await keepScreenshotNote(page, 'Iconic one')
  await keepScreenshotNote(page, 'Iconic two') // shares the tag, so Related suggests the first
  await page.getByRole('region', { name: 'Related' }).getByRole('button', { name: 'Add link to Iconic one' }).click()
  await page.getByRole('button', { name: 'Edit link https://example.com/guide' }).click()
  // Count only once the page has settled: the saved link replaces the Related suggestion, and a
  // count taken before that points past the last button (CI run 47117820652).
  await expect(page.getByRole('button', { name: 'Remove link to Iconic one' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add link to Iconic one' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save link' })).toBeVisible()

  const buttons = page.locator('main article button:not(.thumb), header button[aria-label="Settings"]') // the thumbnail shows the image itself
  const count = await buttons.count()
  expect(count).toBeGreaterThan(6)
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i)
    const name = await button.getAttribute('aria-label')
    expect(name, `button ${i} has a name`).toBeTruthy()
    await expect(button, `${name} shows an icon`).toHaveText('')
    await expect(button.locator('svg'), `${name} draws an icon`).toBeAttached()
    await expect(button, `${name} has a tooltip`).toHaveAttribute('title', /\S/)
  }
  await expect(page.getByRole('button', { name: 'Save link' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove link to Iconic one' })).toBeVisible()
})

// PR #11 review: what the in-place editing must keep from the old form, and the add-link controls.
test('E2E-006 focus returns to the pencil after an edit is saved or cancelled', async ({ page }) => {
  await keepScreenshotNote(page, 'Focus note')
  await editAttribute(page, 'Title', 'Focus note v2')
  await expect(page.getByRole('button', { name: 'Edit title' })).toBeFocused()
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await page.getByLabel('Tags', { exact: true }).press('Escape')
  await expect(page.getByRole('button', { name: 'Edit tags' })).toBeFocused()
})

test('E2E-006 Add link has Save and Cancel icons, and the capture time shows once', async ({ page }) => {
  await keepScreenshotNote(page, 'Buttons note')
  await expect(page.locator('.note-head .hint')).toHaveText('Screenshot')

  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('New link', { exact: true }).fill('https://example.com/thrown')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByLabel('New link', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('New link', { exact: true }).fill('https://example.com/clicked')
  await page.getByRole('button', { name: 'Save link', exact: true }).click()
  const links = page.getByRole('list', { name: 'URLs', exact: true }).getByRole('link')
  await expect(links).toHaveText(['https://example.com/guide', 'https://example.com/clicked'])
})

test('E2E-006 Add link shows a failed save instead of staying silent', async ({ page }) => {
  await keepScreenshotNote(page, 'Broken note')
  // From here the store fails every note save, as if its disk were gone.
  await page.route('**/api/store/notes/*', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500, body: '{}' }) : route.fallback()))
  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('New link', { exact: true }).fill('https://example.com/lost')
  await page.getByLabel('New link', { exact: true }).press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Could not add the link.')
})

// A large upload (2026-12-03 report): the draft shows the same fixed-size thumbnail as a saved note,
// never the full image stretched to the height of the form beside it; a click opens it full size.
test('E2E-007 a large screenshot is a fixed-size thumbnail in the draft review, not stretched', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#/you')
  await upload(page, await textScreenshot(page, 'wide.png', ['Wide screenshot'], { width: 2400, height: 1600 })) // text, or it is Ignored
  const thumb = page.getByRole('button', { name: 'Open the uploaded screenshot' })
  const box = await thumb.boundingBox()
  expect(box?.width).toBeLessThanOrEqual(112)
  expect(box?.height).toBeLessThanOrEqual(84)
  await thumb.click()
  const full = page.getByRole('dialog', { name: 'Uploaded screenshot' }).getByRole('img')
  const size = await full.boundingBox()
  expect(size && Math.abs(size.width / size.height - 1.5)).toBeLessThan(0.02) // keeps 2400 x 1600's shape
  await page.keyboard.press('Escape')
})
