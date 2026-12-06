// TC-032: what the app says when the store refuses a PDF. A 503 carries the store's own reason
// (queue full, not set up; plan OQ-P3); other refusals keep the app's fixed wording.
import { afterEach, expect, test, vi } from 'vitest'
import { uploadPdf } from './pdfApi'

const PDF = new File(['%PDF-1.7\n'], 'survey.pdf', { type: 'application/pdf' })
const QUEUE_FULL = 'Too many PDFs are waiting to convert. Try again when some have finished.'

afterEach(() => vi.unstubAllGlobals())

function answer(status: number, body: unknown): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}

test.each([
  [400, { error: 'This file is not a PDF.' }, 'This file is not a PDF.'],
  [503, { error: QUEUE_FULL }, QUEUE_FULL],
  [500, { error: 'The store could not do that.' }, 'Could not store this PDF. Please try again.'],
  [503, 'not an object', 'Could not store this PDF. Please try again.'],
])('a %i answer is shown as the right message', async (status, body, message) => {
  answer(status, body)
  expect(await uploadPdf(PDF)).toEqual({ ok: false, message })
})

test('a file that is not a PDF is refused before anything is sent', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  expect(await uploadPdf(new File(['<html></html>'], 'notes.pdf', { type: 'application/pdf' }))).toEqual({ ok: false, message: 'This file is not a PDF.' })
  expect(fetch).not.toHaveBeenCalled()
})
