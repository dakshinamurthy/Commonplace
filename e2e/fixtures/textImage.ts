import type { Page } from '@playwright/test'

type UploadFile = { name: string; mimeType: string; buffer: Buffer }

// A PNG of black text on white, drawn on a canvas inside the page, so no image files sit in the
// repository. Stands in for `guide-agent.png` and `hostile.png` of the test plan. One line per
// entry in `lines`, in a large monospace face so OCR reads it reliably.
// `size` draws a larger canvas, for checks of how a big image is shown.
export async function textScreenshot(page: Page, name: string, lines: string[], size?: { width: number; height: number }): Promise<UploadFile> {
  const dataUrl = await page.evaluate(({ text, size }) => {
    const canvas = document.createElement('canvas')
    canvas.width = size?.width ?? 1400
    canvas.height = size?.height ?? 40 + text.length * 90
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no canvas')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#000000'
    context.font = '48px "Courier New", Courier, monospace'
    context.textBaseline = 'top'
    text.forEach((line, index) => context.fillText(line, 30, 30 + index * 90))
    return canvas.toDataURL('image/png')
  }, { text: lines, size })
  return { name, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1] ?? '', 'base64') }
}

// `guide-agent.png` of the test plan: "Agent guide https://example.com/guide".
export function guideAgent(page: Page): Promise<UploadFile> {
  return textScreenshot(page, 'guide-agent.png', ['Agent guide', 'https://example.com/guide'])
}

// `hostile.png` of the test plan: text that is a script address.
export function hostile(page: Page): Promise<UploadFile> {
  return textScreenshot(page, 'hostile.png', ['javascript:alert(1)'])
}

// A screenshot with a line of plain text, for flows that need a draft to work on. A blank image is
// no longer one: an image with no text is Ignored and nothing is kept (T-006, D-17).
export function noteScreenshot(page: Page): Promise<UploadFile> {
  return textScreenshot(page, 'note.png', ['Plain note'])
}
