import { expect, type Page, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rulesFixture } from './fixtures/watch'
import { blankScreenshot } from './fixtures/upload'

// The built demo, opened from disk with no server (R-016, D-13). Runs on the `demo` project only.
const DEMO_FILE = resolve('dist-demo/commonplace-demo.html')
const DEMO_URL = `${pathToFileURL(DEMO_FILE).href}#/inbox`
const custom = { name: 'rules-custom-watch.md', mimeType: 'text/markdown', buffer: Buffer.from(rulesFixture('rules-custom-watch.md')) }

// Records every CSP violation and console error from the first byte of the page on.
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { cspViolations: seen })
    document.addEventListener('securitypolicyviolation', (event) => seen.push(`${event.violatedDirective} ${event.blockedURI}`))
  })
  return async () => [...problems, ...(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations))]
}

async function addDemoNote(page: Page, title: string): Promise<void> {
  await page.getByLabel('Demo note title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add demo note' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

// E2E-009 / TC-009 (R-016, UF-010): the demo works on file:// with embedded rules and no upload.
test.describe('E2E-009 standalone demo on file://', () => {
  test('shows the demo banner and no CSP violation, and refuses upload without storing anything', async ({ page }) => {
    const problems = await watchForViolations(page)
    await page.goto(DEMO_URL)

    await expect(page.getByText(/demo: do not store sensitive screenshots/i)).toBeVisible()
    await expect(page.getByLabel('Upload screenshot')).toBeDisabled()
    await expect(page.getByText('Upload needs the served app')).toBeVisible()
    // A disabled control cannot be driven, so the attempt may be refused by the browser itself.
    await page.getByLabel('Upload screenshot').setInputFiles(blankScreenshot(), { timeout: 2000 }).catch(() => undefined)
    await expect(page.getByRole('heading', { name: 'Drafts (0)' })).toBeVisible()
    await expect(page.getByText('Review draft')).toHaveCount(0)
    expect(await problems()).toEqual([])
  })

  test('classifies a demo note with the embedded rules, with no server', async ({ page }) => {
    const problems = await watchForViolations(page)
    await page.goto(DEMO_URL)

    await addDemoNote(page, 'Agent talk')
    await page.getByRole('button', { name: 'Worth watching?' }).click()
    await page.getByLabel('Goal', { exact: true }).fill('learn agent loops')
    await page.getByLabel('Reviewed', { exact: true }).selectOption('metadata')
    await page.getByRole('button', { name: 'Classify' }).click()

    const verdict = page.getByRole('region', { name: 'Verdict' })
    await expect(verdict).toContainText('Not enough evidence')
    await expect(verdict).toContainText('Only metadata was reviewed for "learn agent loops"')
    expect(await problems()).toEqual([])
  })

  test('a custom rules file can still be loaded and then decides the verdict', async ({ page }) => {
    await page.goto(DEMO_URL)
    await addDemoNote(page, 'Agent talk')
    await page.getByRole('button', { name: 'Worth watching?' }).click()
    await page.getByLabel('Goal', { exact: true }).fill('g')
    await page.getByLabel('Reviewed', { exact: true }).selectOption('metadata')

    await page.getByLabel('Load rules file').setInputFiles(custom)
    await page.getByRole('button', { name: 'Classify' }).click()

    await expect(page.getByText('Using custom rules from rules-custom-watch.md (this tab only)')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Verdict' })).toContainText('Custom says watch')
  })

  // E2E-022 / TC-043 (R-014): in the demo, Use default rules returns to the embedded rules.
  test('Use default rules goes back to the embedded rules and the banner goes', async ({ page }) => {
    await page.goto(DEMO_URL)
    await addDemoNote(page, 'Agent talk')
    await page.getByRole('button', { name: 'Worth watching?' }).click()
    await page.getByLabel('Goal', { exact: true }).fill('learn agent loops')
    await page.getByLabel('Reviewed', { exact: true }).selectOption('metadata')
    await page.getByLabel('Load rules file').setInputFiles(custom)
    await page.getByRole('button', { name: 'Classify' }).click()
    await expect(page.getByRole('region', { name: 'Verdict' })).toContainText('Custom says watch')

    await page.getByRole('button', { name: 'Use default rules' }).click()
    await page.getByRole('button', { name: 'Classify' }).click()

    await expect(page.getByText('Using custom rules from rules-custom-watch.md (this tab only)')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Verdict' })).toContainText('Not enough evidence')
  })

  test('keeps its notes in its own database, apart from the served app', async ({ page }) => {
    await page.goto(DEMO_URL)
    await addDemoNote(page, 'Agent talk')

    const names = await page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name))

    expect(names).toEqual(['commonplace-demo'])
  })
})

// Another app's database in the same browser profile: what a demo opened from disk shares its
// origin-less storage with (M-11). Made by hand, because only the demo's own code runs in the page.
async function createNeighbourDatabase(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('commonplace', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('notes', { keyPath: 'id' })
        request.onerror = () => reject(new Error('could not create the neighbour database'))
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('notes', 'readwrite')
          tx.objectStore('notes').put({ id: 'served-app-note' })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
        }
      }),
  )
}

// Reads the neighbour database without creating it: `undefined` when it does not exist.
async function neighbourNoteCount(page: Page): Promise<number | undefined> {
  return page.evaluate(async () => {
    const existing = (await indexedDB.databases()).some((database) => database.name === 'commonplace')
    if (!existing) return undefined
    return new Promise<number>((resolve, reject) => {
      const request = indexedDB.open('commonplace')
      request.onerror = () => reject(new Error('could not open the neighbour database'))
      request.onsuccess = () => {
        const db = request.result
        const count = db.transaction('notes').objectStore('notes').count()
        count.onsuccess = () => {
          db.close()
          resolve(count.result)
        }
      }
    })
  })
}

// T-015 (moved from T-014), E2E-016 / TC-SEC-011 in the demo build: Delete all data removes the
// database named `commonplace-demo` and nothing else (D-13, D-24, M-11).
test.describe('E2E-016 delete all data in the demo build', () => {
  test('clears only commonplace-demo and leaves another database of the same profile alone', async ({ page }) => {
    await page.goto(DEMO_URL)
    await createNeighbourDatabase(page)
    await addDemoNote(page, 'Agent talk')
    await page.addInitScript(() => {
      const original = IDBFactory.prototype.deleteDatabase
      IDBFactory.prototype.deleteDatabase = function (this: IDBFactory, name: string) {
        sessionStorage.setItem('deleted', [sessionStorage.getItem('deleted'), name].filter(Boolean).join(','))
        return original.call(this, name)
      }
    })
    await page.reload()
    expect((await page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name))).sort()).toEqual(['commonplace', 'commonplace-demo'])

    await page.getByRole('link', { name: 'Notes', exact: true }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Delete all data' }).click()
    await page.getByRole('button', { name: 'Yes, delete everything' }).click()

    await expect(page.getByText('No notes yet — upload a screenshot')).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('deleted'))).toBe('commonplace-demo')
    expect(await neighbourNoteCount(page)).toBe(1)
    await page.getByRole('link', { name: 'Notes', exact: true }).click()
    await expect(page.getByText('No notes yet — upload a screenshot')).toBeVisible()
  })
})

// TC-SEC-001 (F-1, M-1), demo half: the hash policy is enforced by the browser, and an insecure
// context gets its message (M-15).
test.describe('TC-SEC-001 demo CSP in the browser', () => {
  test('a demo file whose script was changed after the build is blocked, and nothing runs', async ({ page }, testInfo) => {
    const tampered = testInfo.outputPath('tampered-demo.html')
    writeFileSync(tampered, readFileSync(DEMO_FILE, 'utf8').replace('<script type="module" crossorigin>', '<script type="module" crossorigin>;'))
    const problems = await watchForViolations(page)

    await page.goto(`${pathToFileURL(tampered).href}#/inbox`)

    await expect.poll(async () => (await problems()).some((problem) => problem.includes('script-src'))).toBe(true)
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })

  test('an insecure context shows "Open over HTTPS or localhost"', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }))

    await page.goto(DEMO_URL)

    await expect(page.getByText('Open over HTTPS or localhost')).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })
})
