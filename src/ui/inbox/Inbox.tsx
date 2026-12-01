import { type ChangeEvent, useState } from 'react'
import { addImage } from '../../capture'
import type { Draft } from '../../notes'
import { logFailure } from '../logFailure'
import { EMPTY_MESSAGE } from '../messages'
import { DraftReview } from './DraftReview'
import { notifyDraftsChanged, useDrafts } from './useDrafts'

// Inbox (wireframe 1): upload on the left with the list of drafts, the selected draft on the right.
export function Inbox() {
  const state = useDrafts()
  const [selectedId, setSelectedId] = useState<string>()
  const [uploadError, setUploadError] = useState<string>()

  async function onFileChosen(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      const result = await addImage(file)
      setUploadError(result.ok ? undefined : result.message)
      if (result.ok) setSelectedId(result.draftId)
      notifyDraftsChanged()
    } catch (failure) {
      logFailure('Could not store the upload.', failure)
      setUploadError('Could not store this file. Please try again.')
    }
    // Clearing the input lets the same file be chosen again.
    input.value = ''
  }

  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not read your drafts.</p>
  const selected = state.drafts.find((draft) => draft.id === selectedId) ?? state.drafts[0]

  return (
    <div className="inbox">
      <div className="inbox-side">
        <UploadBox onFileChosen={onFileChosen} error={uploadError} />
        <DraftList drafts={state.drafts} selectedId={selected?.id} onSelect={setSelectedId} />
      </div>
      <div className="inbox-main">
        {selected ? <DraftReview key={selected.id} draft={selected} /> : <p>{emptyText(state.noteCount)}</p>}
      </div>
    </div>
  )
}

// The first-use message says "No notes yet"; once notes exist it would be wrong, so say what is empty.
function emptyText(noteCount: number): string {
  return noteCount === 0 ? EMPTY_MESSAGE : 'No drafts to review — upload a screenshot'
}

type UploadBoxProps = { onFileChosen: (event: ChangeEvent<HTMLInputElement>) => void; error: string | undefined }

function UploadBox({ onFileChosen, error }: UploadBoxProps) {
  return (
    <section className="box">
      <h2>Upload</h2>
      <label>
        <span>Upload screenshot</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChosen} />
      </label>
      <p className="hint">PNG, JPEG or WebP, up to 10 MB, 25 megapixels</p>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

type DraftListProps = { drafts: Draft[]; selectedId: string | undefined; onSelect: (id: string) => void }

function DraftList({ drafts, selectedId, onSelect }: DraftListProps) {
  return (
    <section className="box">
      <h2>Drafts ({drafts.length})</h2>
      <ul className="drafts">
        {drafts.map((draft) => (
          <li key={draft.id}>
            <button type="button" aria-current={draft.id === selectedId ? 'true' : undefined} onClick={() => onSelect(draft.id)}>
              {draftName(draft)}
            </button>
            <span className="hint"> · {draftStatus(draft)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function draftName(draft: Draft): string {
  const time = new Date(draft.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `Screenshot ${time}`
}

function draftStatus(draft: Draft): string {
  if (draft.ocrStatus === 'pending') return 'reading text…'
  return draft.ocrStatus === 'failed' ? 'text not read' : 'ready'
}
