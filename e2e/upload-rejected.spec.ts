import { expect, test } from '@playwright/test'
import { MB, padTo, pngHeader } from './fixtures/images'
import { storedCounts, upload } from './fixtures/upload'

const NOT_AN_IMAGE = 'File must be a PNG, JPEG or WebP under 10 MB'
const TOO_LARGE = 'Image is too large: max 25 megapixels'

// E2E-010 / TC-010: rejected uploads show the R-001 message and store nothing (D-18, M-5).
test('E2E-010 rejected uploads show their message and store nothing', async ({ page }) => {
  await page.goto('/#/inbox')
  const alert = page.getByRole('alert')

  await upload(page, { name: 'not-image.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') })
  await expect(alert).toHaveText(NOT_AN_IMAGE)

  const twelveMb = padTo(pngHeader(400, 300), 12 * MB)
  await upload(page, { name: 'big-12mb.png', mimeType: 'image/png', buffer: Buffer.from(twelveMb) })
  await expect(alert).toHaveText(NOT_AN_IMAGE)

  // A valid header that declares 30000 x 30000 pixels: refused before any decode.
  const huge = Buffer.from(pngHeader(30000, 30000))
  await upload(page, { name: 'huge-dims.png', mimeType: 'image/png', buffer: huge })
  await expect(alert).toHaveText(TOO_LARGE)

  expect(await storedCounts(page)).toEqual({ drafts: 0, attachments: 0, notes: 0 })
})

test('E2E-010 a text file named .png is refused by its bytes, not its name', async ({ page }) => {
  await page.goto('/#/inbox')

  await upload(page, { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('plain text inside') })

  await expect(page.getByRole('alert')).toHaveText(NOT_AN_IMAGE)
  expect((await storedCounts(page)).drafts).toBe(0)
})
