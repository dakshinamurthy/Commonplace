import { useState } from 'react'
import { discardDraft, keepDraft, saveDraft } from '../../notes'
import { UPLOAD_DISABLED_MESSAGE } from '../demoMode'
import { logFailure } from '../logFailure'
import { StorageFull } from '../StorageFull'
import { TextField } from '../TextField'
import { openKeptNote } from './useDraftForm'

// The standalone demo has no OCR, so there is no upload (D-13, security E-1): the box is shown
// disabled with the reason, and the only way to get a note to classify is the title-only form below.
export function DemoUploadBox() {
  return (
    <section className="box">
      <h2>Upload</h2>
      <label>
        <span>Upload screenshot</span>
        <input type="file" disabled />
      </label>
      <p role="status" className="hint">
        {UPLOAD_DISABLED_MESSAGE}
      </p>
    </section>
  )
}

// A one-pixel transparent PNG. A note needs an image (D-3), and a demo note has none to show.
const PLACEHOLDER_IMAGE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// Makes a note from a title alone, so the Notes screens can be tried without a screenshot (E2E-009).
// It goes through the same draft-then-Keep path as a real capture, so the title is checked the same way.
export function DemoNoteBox() {
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)

  async function add(): Promise<void> {
    setError(undefined)
    setStorageFull(false)
    try {
      const result = await addDemoNote(title)
      if (result.ok) return openKeptNote(result.noteId)
      if (result.reason === 'storage-full') return setStorageFull(true)
      setError(result.message)
    } catch (failure) {
      logFailure('Could not add the demo note.', failure)
      setError(FAILED)
    }
  }

  return (
    <section className="box">
      <h2>Demo note</h2>
      <TextField label="Demo note title" value={title} onChange={setTitle} hint="A note with a title only, to try the Notes screens" />
      {error && <p role="alert">{error}</p>}
      {storageFull && <StorageFull />}
      <button type="button" onClick={add}>
        Add demo note
      </button>
    </section>
  )
}

async function addDemoNote(title: string) {
  const draftId = crypto.randomUUID()
  const attachmentId = crypto.randomUUID()
  const bytes = Uint8Array.from(atob(PLACEHOLDER_IMAGE), (char) => char.charCodeAt(0))
  const image = { id: attachmentId, data: new Blob([bytes], { type: 'image/png' }), mime: 'image/png' as const }
  const draft = { id: draftId, attachmentId, ocrText: '', urls: [], ocrStatus: 'done' as const, capturedAt: new Date().toISOString() }
  const saved = await saveDraft(draft, image)
  if (!saved.ok) return saved
  const kept = await keepDraft(draftId, { title, text: '', tags: [], urls: [] })
  // A refused title (empty, too long) must not leave a draft behind in a demo with no upload.
  if (!kept.ok) await discardDraft(draftId)
  return kept
}
