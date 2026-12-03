import type { Page } from '@playwright/test'
import { blankPng } from './images'

export const EMPTY_MESSAGE = 'No notes yet — upload a screenshot'

type UploadFile = { name: string; mimeType: string; buffer: Buffer }

// `blank.png` of the test plan: plain white, 400 x 300.
export function blankScreenshot(): UploadFile {
  return { name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(blankPng(400, 300)) }
}

// Through + New › Upload (URL notes R-002): choose the file in the dialog, then Upload. A refused
// file leaves the dialog open with its message, as a user would see it.
export async function upload(page: Page, file: UploadFile): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Upload a screenshot' })
  // After a refused file the dialog is still open, as for a user trying another file.
  if (!(await dialog.isVisible())) {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('menuitem', { name: /Upload/ }).click()
  }
  await page.getByLabel('Upload screenshot').setInputFiles(file)
  await dialog.getByRole('button', { name: 'Upload', exact: true }).click()
}

// Counts the records in the app's IndexedDB stores, the way the test plan asks (`page.evaluate`).
export async function storedCounts(page: Page): Promise<{ drafts: number; attachments: number; notes: number }> {
  const response = await page.request.get('/api/store/counts')
  return (await response.json()) as { drafts: number; attachments: number; notes: number }
}
