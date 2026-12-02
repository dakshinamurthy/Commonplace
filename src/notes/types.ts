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
  findings?: Findings
}

// What the reviewer found out about a video for "Worth watching?" (technical design, Findings).
// `rules` has its own copy of this shape and imports nothing from here; `ui` passes one to the other.
export type Findings = {
  goal: string
  reviewed: 'metadata' | 'transcript' | 'footage'
  segment?: { start: string; end: string } // `mm:ss`
  reference?: { url: string; supports: string }
  addedValue?: 'low' | 'high'
  offGoal: boolean
  claims: Claim[]
}

export type Claim = { text: string; timestamp: string; status: 'supported' | 'contradicted' | 'unverified' }

// What the reviewer typed into the draft form; Keep turns it into a Note.
export type NoteEdits = {
  title: string
  text: string
  tags: string[]
  urls: string[]
}
