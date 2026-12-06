// The records kept in IndexedDB (technical design, Data model). Ids come from crypto.randomUUID().
export type Attachment = {
  id: string
  data: Blob
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
}

// Where a draft or note came from (URL notes D-2). Records written before links existed have no
// `source`; `sourceOf` reads them as screenshots, so no database upgrade is needed.
export type Source = 'screenshot' | 'link' | 'markdown' | 'pdf'

export function sourceOf(record: { source?: Source }): Source {
  return record.source ?? 'screenshot'
}

const SOURCE_LABELS: Record<Source, string> = { screenshot: 'Screenshot', link: 'Link', markdown: 'Markdown file', pdf: 'PDF' }

// What the lists and the note page call a record's kind.
export function sourceLabel(record: { source?: Source }): string {
  return SOURCE_LABELS[sourceOf(record)]
}

export type Draft = {
  id: string
  source?: Source
  attachmentId?: string // a screenshot's image; a link has none
  title?: string // a link's fetched title (URL notes T-003)
  fetchStatus?: 'pending' | 'done' | 'failed' // links only: the title fetch
  ocrText: string
  urls: string[]
  ocrStatus: 'pending' | 'done' | 'failed'
  capturedAt: string
  read?: boolean // set by the store; a new draft is unread
  tags?: string[] // a screenshot's tags as Claude suggested them, or an imported item's (instagram-import D-5)
  suggestStatus?: 'pending' | 'done' | 'failed' // screenshots only: Claude's title and tags
}

export type Note = {
  id: string
  title: string
  text: string
  tags: string[]
  urls: string[]
  source?: Source
  attachmentId?: string // a screenshot's image; a link has none
  capturedAt: string
  updatedAt: string
  read: boolean // false until the note is opened (read-unread DoD-1, DoD-2)
  pdfStatus?: PdfStatus // PDF notes only (pdf-ingest spike)
  textTrimmed?: boolean // a list copy of a PDF note, its text cut to the first 300 characters (design D-3)
}

// A PDF note appears at once while Docling converts it, then fills in; a scan has no text.
export type PdfStatus = 'converting' | 'done' | 'notext' | 'failed'

// What the reviewer typed into the draft form; Keep turns it into a Note.
export type NoteEdits = {
  title: string
  text: string
  tags: string[]
  urls: string[]
}
