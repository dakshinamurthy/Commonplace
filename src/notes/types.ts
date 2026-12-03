// The records kept in IndexedDB (technical design, Data model). Ids come from crypto.randomUUID().
export type Attachment = {
  id: string
  data: Blob
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
}

// Where a draft or note came from (URL notes D-2). Records written before links existed have no
// `source`; `sourceOf` reads them as screenshots, so no database upgrade is needed.
export type Source = 'screenshot' | 'link'

export function sourceOf(record: { source?: Source }): Source {
  return record.source ?? 'screenshot'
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
}

// What the reviewer typed into the draft form; Keep turns it into a Note.
export type NoteEdits = {
  title: string
  text: string
  tags: string[]
  urls: string[]
}
