import { useEffect, useState } from 'react'
import { type Draft, sourceOf } from '../../notes'
import { isDemo } from '../demoMode'
import { EMPTY_MESSAGE } from '../messages'
import { DemoNoteBox } from './DemoInbox'
import { DraftReview } from './DraftReview'
import { clearDraftSelection, onSelectDraft, peekDraftSelection, useDrafts } from './useDrafts'
import { useRecoverDrafts } from './useUpload'

// Inbox (URL notes R-013, prototype v7): the drafts as a grid of cards. Opening one splits the
// screen, the cards in a column on the left and its review on the right; ✕ or Escape closes it.
// New drafts arrive through + New, which opens them here.
export function Inbox() {
  const state = useDrafts()
  const [openId, setOpenId] = useState<string | undefined>(peekDraftSelection)
  useEffect(() => {
    clearDraftSelection()
    return onSelectDraft(setOpenId)
  }, [])
  useRecoverDrafts()
  const open = state.status === 'ready' ? state.drafts.find((draft) => draft.id === openId) : undefined
  useCloseOnEscape(open !== undefined, () => setOpenId(undefined))

  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not read your drafts.</p>
  const cards = <DraftCards drafts={state.drafts} openId={open?.id} onOpen={setOpenId} />

  return (
    <div className="inbox">
      {isDemo() && <DemoNoteBox />}
      {state.drafts.length === 0 && <p>{emptyText(state.noteCount)}</p>}
      {open ? (
        <div className="split">
          <div className="split-list">{cards}</div>
          <div className="split-detail">
            <button type="button" className="icon-button split-close" aria-label="Close draft" title="Close (Esc)" onClick={() => setOpenId(undefined)}>
              ✕
            </button>
            <DraftReview key={open.id} draft={open} />
          </div>
        </div>
      ) : (
        cards
      )}
    </div>
  )
}

// Escape closes the open draft, unless a dialog is open: then Escape is the dialog's.
function useCloseOnEscape(active: boolean, close: () => void): void {
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, close])
}

// The first-use message says "No notes yet"; once notes exist it would be wrong, so say what is empty.
function emptyText(noteCount: number): string {
  return noteCount === 0 ? EMPTY_MESSAGE : 'No drafts to review — choose + New to add a link or a screenshot'
}

type DraftCardsProps = { drafts: Draft[]; openId: string | undefined; onOpen: (id: string) => void }

function DraftCards({ drafts, openId, onOpen }: DraftCardsProps) {
  return (
    <section aria-labelledby="drafts-heading">
      <h2 id="drafts-heading">Drafts ({drafts.length})</h2>
      <ul className={openId ? 'draft-cards column' : 'draft-cards'} aria-label="Drafts">
        {drafts.map((draft) => (
          <li key={draft.id}>
            <button type="button" className="draft-card" aria-current={draft.id === openId ? 'true' : undefined} onClick={() => onOpen(draft.id)}>
              <span className="draft-card-top">
                <span className="draft-kind">{sourceOf(draft) === 'link' ? 'Link' : 'Screenshot'}</span>
                <span className="hint">{timeOf(draft)}</span>
              </span>
              <span className="draft-card-title">{titleOf(draft)}</span>
              <span className="hint">{siteOf(draft)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// What the card calls the draft: its title, else what is happening to it.
function titleOf(draft: Draft): string {
  if (draft.title) return draft.title
  if (draft.fetchStatus === 'pending') return 'Getting title…'
  if (draft.fetchStatus === 'failed') return 'No title yet: type one'
  if (draft.ocrStatus === 'pending') return 'Reading text…'
  return sourceOf(draft) === 'link' ? siteOf(draft) : 'Untitled screenshot'
}

function siteOf(draft: Draft): string {
  const url = draft.urls[0]
  if (sourceOf(draft) !== 'link' || !url) return draft.ocrStatus === 'failed' ? 'Text not read' : 'From a screenshot'
  return new URL(url).host
}

function timeOf(draft: Draft): string {
  return new Date(draft.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
