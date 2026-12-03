import { Fragment } from 'react'
import { sourceOf } from '../../notes'
import { highlightSegments } from '../../search'
import { routeHash } from '../routes'
import { titleOf, whenOf } from './draftLabels'
import { type Filter, isUnread, type YouItem } from './youItems'

type FilterBarProps = { filter: Filter; onChange: (filter: Filter) => void; unread: number; drafts: number }

// All / Unread / Drafts: which items the list shows (prototype v2).
export function FilterBar({ filter, onChange, unread, drafts }: FilterBarProps) {
  const option = (value: Filter, label: string) => (
    <button type="button" aria-pressed={filter === value} onClick={() => onChange(value)}>
      {label}
    </button>
  )
  return (
    <div className="filters" role="group" aria-label="Show">
      {option('all', 'All')}
      {option('unread', `Unread (${unread})`)}
      {option('drafts', `Drafts (${drafts})`)}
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
        {whenOf(note.capturedAt)} · {sourceOf(note) === 'link' ? 'Link' : 'Screenshot'}
      </span>
      {note.text && <span className="hint you-snippet">{note.text}</span>}
    </div>
  )
}

type DraftRowProps = { item: Extract<YouItem, { kind: 'draft' }>; openId: string | undefined; onOpen: (id: string) => void }

function DraftRow({ item: { draft }, openId, onOpen }: DraftRowProps) {
  return (
    <div className="you-row">
      <button type="button" className="you-draft" aria-current={draft.id === openId ? 'true' : undefined} onClick={() => onOpen(draft.id)}>
        {titleOf(draft)}
      </button>
      <span className="hint you-meta">
        <span className="draft-tag">Draft · to review</span> {whenOf(draft.capturedAt)} · {sourceOf(draft) === 'link' ? 'Link' : 'Screenshot'}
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
