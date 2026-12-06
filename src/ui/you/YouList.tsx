import { Fragment } from 'react'
import { sourceLabel } from '../../notes'
import { highlightSegments } from '../../search'
import { routeHash } from '../routes'
import { classificationLabel, titleOf, whenOf } from './draftLabels'
import { type Filter, isUnread, type YouItem } from './youItems'

type FilterBarProps = { filter: Filter; onChange: (filter: Filter) => void; counts: Record<Filter, number> }

// All / Unread / Drafts: which items the list shows (prototype v2). One row each, the count at the
// right edge, so the three line up (2026-12-04 request). All (0) is also the empty state.
export function FilterBar({ filter, onChange, counts }: FilterBarProps) {
  const option = (value: Filter, label: string) => (
    <button type="button" aria-pressed={filter === value} aria-label={`${label} (${counts[value]})`} onClick={() => onChange(value)}>
      <span>{label}</span>
      <span className="filter-count">{counts[value]}</span>
    </button>
  )
  return (
    <div className="filters" role="group" aria-label="Show">
      {option('all', 'All')}
      {option('unread', 'Unread')}
      {option('drafts', 'Drafts')}
    </div>
  )
}

type YouListProps = { items: YouItem[]; selectedId: string | undefined; openDraftId: string | undefined; onOpenDraft: (id: string) => void }

// One row per item. An unread row has a dot and a bold title; the dot is named, so a screen reader
// hears "Unread" before the title. Titles are untrusted and rendered as text (D-14).
export function YouList({ items, selectedId, openDraftId, onOpenDraft }: YouListProps) {
  return (
    <ul className="you-list" aria-label="You">
      {items.map((item) => (
        <li key={item.kind === 'note' ? item.note.id : item.draft.id} className={isUnread(item) ? 'unread' : undefined}>
          {isUnread(item) ? <span className="unread-dot" role="img" aria-label="Unread" /> : <span className="unread-dot read" aria-hidden="true" />}
          {item.kind === 'note' ? <NoteRow item={item} selectedId={selectedId} /> : <DraftRow item={item} openId={openDraftId} onOpen={onOpenDraft} />}
        </li>
      ))}
    </ul>
  )
}

function NoteRow({ item, selectedId }: { item: Extract<YouItem, { kind: 'note' }>; selectedId: string | undefined }) {
  const { note, terms } = item
  return (
    <div className="you-row">
      <a href={routeHash({ screen: 'note', id: note.id })} aria-current={note.id === selectedId ? 'page' : undefined}>
        <Highlighted text={note.title} terms={terms} />
      </a>
      <span className="hint you-meta">
        {whenOf(note.capturedAt)} · {sourceLabel(note)}
        {note.pdfStatus && note.pdfStatus !== 'done' && <span className="draft-tag"> · {PDF_STATUS[note.pdfStatus]}</span>}
      </span>
      {note.text && <span className="hint you-snippet">{note.text.slice(0, SNIPPET_LENGTH)}</span>}
    </div>
  )
}

// The index holds a PDF's full text (design D-4); a row shows no more than the list copy would (OQ-P4).
const SNIPPET_LENGTH = 300

// A PDF note is listed at once while it converts (pdf-ingest spike, prototype v1).
const PDF_STATUS = { converting: 'Converting…', notext: 'This PDF has no text', failed: 'Could not convert' } as const

type DraftRowProps = { item: Extract<YouItem, { kind: 'draft' }>; openId: string | undefined; onOpen: (id: string) => void }

function DraftRow({ item: { draft }, openId, onOpen }: DraftRowProps) {
  return (
    <div className="you-row">
      <button type="button" className="you-draft" aria-current={draft.id === openId ? 'true' : undefined} onClick={() => onOpen(draft.id)}>
        {titleOf(draft)}
      </button>
      <span className="hint you-meta">
        <span className="draft-tag">Draft · to review</span> {whenOf(draft.capturedAt)} · {sourceLabel(draft)}
        {draft.classification && ` · ${classificationLabel(draft.classification)}`}
      </span>
    </div>
  )
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlightSegments(text, terms).map((segment, position) =>
        segment.match ? <mark key={position}>{segment.text}</mark> : <Fragment key={position}>{segment.text}</Fragment>,
      )}
    </>
  )
}
