import type { Page } from '@playwright/test'
import { blankPng } from './images'

export const EMPTY_MESSAGE = 'No notes yet — upload a screenshot'

type UploadFile = { name: string; mimeType: string; buffer: Buffer }

// `blank.png` of the test plan: plain white, 400 x 300.
export function blankScreenshot(): UploadFile {
  return { name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(blankPng(400, 300)) }
}

export async function upload(page: Page, file: UploadFile): Promise<void> {
  await page.getByLabel('Upload screenshot').setInputFiles(file)
}

// Counts the records in the app's IndexedDB stores, the way the test plan asks (`page.evaluate`).
export async function storedCounts(page: Page): Promise<{ drafts: number; attachments: number; notes: number }> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('commonplace')
        request.onerror = () => reject(new Error('could not open the database'))
        request.onsuccess = () => {
          const db = request.result
          const names = ['drafts', 'attachments', 'notes'] as const
          const present = names.filter((name) => db.objectStoreNames.contains(name))
          const counts = { drafts: 0, attachments: 0, notes: 0 }
          const tx = db.transaction(present, 'readonly')
          for (const name of present) {
            tx.objectStore(name).count().onsuccess = (event) => {
              counts[name] = (event.target as IDBRequest<number>).result
            }
          }
          tx.oncomplete = () => {
            db.close()
            resolve(counts)
          }
        }
      }),
  )
}
