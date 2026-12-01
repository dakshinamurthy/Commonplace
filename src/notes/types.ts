// The records kept in IndexedDB (technical design, Data model). Ids come from crypto.randomUUID().
export type Attachment = {
  id: string
  data: Blob
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
}

export type Draft = {
  id: string
  attachmentId: string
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
  attachmentId: string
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
