import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Smoke flow for PDF ingest, steps agreed with the user on 2026-12-06. It runs against the real
// app on a throwaway database (verify.launch in .sdlc/config.yaml): real Docling, offline, and one
// real question to Claude.
const survey = { name: 'survey.pdf', mimeType: 'application/pdf', buffer: readFileSync(new URL('../fixtures/survey.pdf', import.meta.url)) }

test('a PDF is uploaded, converted into parts, asked about, and listed', async ({ page }) => {
  await test.step('1 Open the app and see the Inbox', async () => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'New', exact: true })).toBeVisible()
  })

  await test.step('2 Upload survey.pdf; its note opens saying it is converting', async () => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('menuitem', { name: /Upload/ }).click()
    await page.getByLabel('Upload screenshot or PDF').setInputFiles(survey)
    await page.getByRole('dialog', { name: 'Upload a screenshot or PDF' }).getByRole('button', { name: 'Upload', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Converting on this computer')
  })

  const parts = page.getByRole('list', { name: 'Parts' })
  await test.step('3 Within 2 minutes it shows 6 parts, with 2.2 Sampling and the site table', async () => {
    await expect(parts.getByRole('listitem')).toHaveCount(6, { timeout: 120_000 })
    await expect(parts.getByRole('listitem', { name: '2 Methods › 2.2 Sampling' })).toContainText('dawn')
    await expect(parts.getByRole('table').first().getByRole('columnheader')).toHaveText(['Species', 'North Marsh', 'Reed Lake', 'Long Meadow'])
  })

  const question = page.getByLabel('Question')
  const askButton = page.getByRole('button', { name: 'Ask', exact: true })
  await test.step('4 Ask when counts were made; Claude answers, labelled, with parts sent and cited', async () => {
    await question.fill('When were counts made?')
    await askButton.click()
    const answer = page.getByLabel("Claude's answer")
    await expect(answer).toContainText("Claude's answer, from your PDF's parts", { timeout: 120_000 })
    await expect(answer).toContainText(/Sent \d+ parts?/)
    await expect(answer.getByRole('button').first()).toBeVisible()
  })

  await test.step('5 Ask xyzzy; no part matches and Claude is not called', async () => {
    const asks: string[] = []
    page.on('request', (request) => { if (request.url().includes('/ask')) asks.push(request.url()) })
    await question.fill('xyzzy')
    await askButton.click()
    await expect(page.getByText('No part of this PDF matches your question')).toBeVisible()
    expect(asks).toHaveLength(1) // the one request to the store, which answers no-match without Claude
  })

  await test.step('6 The notes list shows the PDF note with the PDF label', async () => {
    await page.goto('/#/you')
    await expect(page.getByRole('list', { name: 'You' }).getByRole('listitem').filter({ hasText: 'survey' })).toContainText('PDF')
  })
})
