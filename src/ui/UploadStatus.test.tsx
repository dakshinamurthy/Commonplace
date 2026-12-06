// TC-020 (R-009, R-012, D-4): what the Upload dialog says while it waits, and when an image is
// Ignored. Cancel and opening the draft are driven in e2e/ocr.spec.ts and e2e/classify.spec.ts.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { UploadStatus } from './UploadStatus'

describe('UploadStatus', () => {
  it.each([
    ['reading', 'Reading text…'],
    ['classifying', 'Classifying…'],
  ] as const)('while %s it says so in a status line', (phase, text) => {
    expect(renderToStaticMarkup(<UploadStatus progress={{ phase }} fileName="shot.png" />)).toBe(`<p role="status">${text}</p>`)
  })

  it.each([
    ['no-text', 'Ignored: no text found'],
    ['unsafe', 'Ignored: looks unsafe'],
  ] as const)('an image ignored for %s is named in an alert', (reason, text) => {
    const html = renderToStaticMarkup(<UploadStatus progress={{ phase: 'ignored', reason }} fileName="odd.png" />)
    expect(html).toBe(`<p role="alert">${text}. Nothing was kept from odd.png.</p>`)
  })

  it('says nothing before an upload starts', () => {
    expect(renderToStaticMarkup(<UploadStatus progress={undefined} fileName="shot.png" />)).toBe('')
  })
})
