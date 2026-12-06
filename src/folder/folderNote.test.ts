import { describe, expect, test } from 'vitest'
import { folderNote, isFolderFile, markdownNote } from './folderNote'

const NOW = '2026-12-03T10:00:00.000Z'
const PNG_1x1 = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

describe('which files a Sync reads', () => {
  test('markdown, images and PDFs (pdf-ingest spike), by extension', () => {
    expect(['a.md', 'b.MARKDOWN', 'c.png', 'd.jpeg', 'e.jpg', 'f.webp', 'g.pdf', 'h.PDF'].every(isFolderFile)).toBe(true)
    expect(['notes.txt', 'doc.pdfx', '.DS_Store', 'md'].some(isFolderFile)).toBe(false)
  })
})

describe('markdownNote', () => {
  test('the title is the first # heading; the text is kept and its links found', () => {
    const note = markdownNote('reading.md', 'Intro\n# Reading list\n- https://duckdb.org/docs/\n', NOW)
    expect(note).toMatchObject({ title: 'Reading list', source: 'markdown', read: false, capturedAt: NOW, urls: ['https://duckdb.org/docs/'] })
    expect(note.text).toBe('Intro\n# Reading list\n- https://duckdb.org/docs/\n')
  })

  test('without a heading, the title is the file name without .md', () => {
    expect(markdownNote('Weekly notes.md', 'plain text', NOW).title).toBe('Weekly notes')
  })

  test('a title is cut to 200 characters, the most a note title may have', () => {
    expect(markdownNote('long.md', `# ${'x'.repeat(300)}`, NOW).title).toHaveLength(200)
  })
})

describe('folderNote', () => {
  test('an image becomes an unread screenshot note named after the file, with its image', async () => {
    const made = await folderNote(new File([PNG_1x1], 'shot.png'), NOW)
    if (!made.ok) throw new Error(made.reason)
    expect(made.note).toMatchObject({ title: 'shot.png', source: 'screenshot', read: false, attachmentId: made.image?.id })
    expect(made.image?.mime).toBe('image/png')
  })

  test('a file named .png that is not an image is refused with the upload message', async () => {
    expect(await folderNote(new File(['not an image'], 'fake.png'), NOW)).toEqual({ ok: false, reason: 'File must be a PNG, JPEG or WebP under 10 MB' })
  })
})
