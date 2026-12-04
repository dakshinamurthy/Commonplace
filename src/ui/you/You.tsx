import { useState } from 'react'
import { type Draft, setDraftRead } from '../../notes'
import { DraftReview } from '../inbox/DraftReview'
import { notifyDraftsChanged, useDrafts } from '../inbox/useDrafts'
import { useRecoverDrafts } from '../inbox/useUpload'
import { NoteView } from '../notes/NoteView'
import { SearchBox } from '../notes/SearchBox'
import { useNoteSearch } from '../notes/useNoteSearch'
import { ReadToggle } from '../ReadToggle'
import { useCloseOnEscape, useMarkDraftRead, useOpenDraft } from './useOpenDraft'
import { type Filter, unreadCount, type YouQuery, youItems } from './youItems'
import { FilterBar, YouList } from './YouList'

// You (prototype v2, signed off): what used to be Inbox and Notes, as one email-style screen. The
// list of drafts and notes is on the left; the open draft or note is on the right. `selectedId`
// comes from the address, so opening a note is following its link.
export function You({ selectedId }: { selectedId: string | undefined }) {
  const drafts = useDrafts()
  const notes = useNoteSearch()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [openDraftId, setOpenDraftId] = useOpenDraft(selectedId)
  useRecoverDrafts()
  const draftList = drafts.status === 'ready' ? drafts.drafts : undefined
  const openDraft = draftList?.find((draft) => draft.id === openDraftId)
  useMarkDraftRead(openDraftId, draftList)
  useCloseOnEscape(openDraft !== undefined, () => setOpenDraftId(undefined))

  if (drafts.status === 'loading' || notes.status === 'loading') return <p>Loading…</p>
  if (drafts.status === 'error' || notes.status === 'error') return <p role="alert">Could not read your notes and drafts.</p>
  return (
    <div className="notes">
      <div className="notes-side">
        <SearchBox query={query} onChange={setQuery} />
        <YouSide
          query={{ drafts: drafts.drafts, index: notes.index, query, filter, openId: openDraft?.id ?? selectedId }}
          onFilter={setFilter}
          selectedId={selectedId}
          onOpenDraft={setOpenDraftId}
        />
      </div>
      <div className="notes-main">{detail(openDraft, selectedId, () => setOpenDraftId(undefined))}</div>
    </div>
  )
}

type YouSideProps = { query: YouQuery; onFilter: (filter: Filter) => void; selectedId: string | undefined; onOpenDraft: (id: string) => void }

// The list card: its heading, the filters (not while searching) and the rows, or why there are none.
function YouSide({ query, onFilter, selectedId, onOpenDraft }: YouSideProps) {
  const items = youItems(query)
  const everyNote = query.index.all()
  const searching = query.query.trim() !== ''
  const total = query.drafts.length + everyNote.length
  return (
    <section className="box">
      <h2>{searching ? `Results (${items.length})` : 'You'}</h2>
      {!searching && <FilterBar filter={query.filter} onChange={onFilter} counts={{ all: total, unread: unreadCount(query.drafts, everyNote), drafts: query.drafts.length }} />}
      {items.length > 0 ? (
        <YouList items={items} selectedId={selectedId} openDraftId={query.drafts.some((draft) => draft.id === query.openId) ? query.openId : undefined} onOpenDraft={onOpenDraft} />
      ) : (
        emptyText(total, query.filter, searching) && <p>{emptyText(total, query.filter, searching)}</p>
      )}
    </section>
  )
}

function detail(openDraft: Draft | undefined, selectedId: string | undefined, close: () => void) {
  if (openDraft) return <OpenDraft key={openDraft.id} draft={openDraft} onClose={close} />
  if (selectedId) return <NoteView key={selectedId} id={selectedId} />
  return <p className="hint">Choose an item. Opening it marks it read.</p>
}

function OpenDraft({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const setRead = async (read: boolean) => {
    await setDraftRead(draft.id, read)
    notifyDraftsChanged()
  }
  return (
    <div className="split-detail">
      <div className="detail-actions">
        <ReadToggle read={draft.read !== false} onChange={setRead} />
        <button type="button" className="icon-button" aria-label="Close draft" title="Close (Esc)" onClick={onClose}>
          ✕
        </button>
      </div>
      <DraftReview draft={draft} />
    </div>
  )
}

// Nothing at all needs no words: the All (0) row says it (2026-12-04 request).
function emptyText(total: number, filter: Filter, searching: boolean): string {
  if (searching) return 'No notes match'
  if (total === 0) return ''
  if (filter === 'unread') return 'Nothing unread'
  return 'No drafts to review — choose + to add a link or a screenshot'
}
