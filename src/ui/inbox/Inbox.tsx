import { type ChangeEvent, useEffect, useState } from 'react'
import { type Draft, sourceOf } from '../../notes'
import { isDemo } from '../demoMode'
import { EMPTY_MESSAGE } from '../messages'
import { StorageFull } from '../StorageFull'
import { DemoNoteBox, DemoUploadBox } from './DemoInbox'
import { DraftReview } from './DraftReview'
import { onSelectDraft, takeDraftSelection, useDrafts } from './useDrafts'
import { useUpload } from './useUpload'

// Inbox (wireframe 1): upload on the left with the list of drafts, the selected draft on the right.
export function Inbox() {
  const state = useDrafts()
  const [selectedId, setSelectedId] = useState<string | undefined>(takeDraftSelection)
  useEffect(() => onSelectDraft(setSelectedId), [])
  const { uploadError, storageFull, onFileChosen } = useUpload(setSelectedId)

  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not read your drafts.</p>
  const selected = state.drafts.find((draft) => draft.id === selectedId) ?? state.drafts[0]

  return (
    <div className="inbox">
      <div className="inbox-side">
        <UploadBox onFileChosen={onFileChosen} error={uploadError} storageFull={storageFull} />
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

type UploadBoxProps = {
  onFileChosen: (event: ChangeEvent<HTMLInputElement>) => void
  error: string | undefined
  storageFull: boolean
}

function UploadBox({ onFileChosen, error, storageFull }: UploadBoxProps) {
  // The standalone demo has no OCR: upload is disabled and a title-only note stands in (D-13).
  if (isDemo()) {
    return (
      <>
        <DemoUploadBox />
        <DemoNoteBox />
      </>
    )
  }
  return (
    <section className="box">
      <h2>Upload</h2>
      <label>
        <span>Upload screenshot</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChosen} />
      </label>
      <p className="hint">PNG, JPEG or WebP, up to 10 MB, 25 megapixels</p>
      {error && <p role="alert">{error}</p>}
      {storageFull && <StorageFull />}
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
  if (sourceOf(draft) === 'link') return draft.title || hostOf(draft.urls[0])
  const time = new Date(draft.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `Screenshot ${time}`
}

function hostOf(url: string | undefined): string {
  return url ? new URL(url).host : 'Link'
}

function draftStatus(draft: Draft): string {
  if (draft.fetchStatus === 'pending') return 'getting title…'
  if (draft.ocrStatus === 'pending') return 'reading text…'
  return draft.ocrStatus === 'failed' ? 'text not read' : 'ready'
}
