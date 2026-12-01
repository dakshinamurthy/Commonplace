import { Fragment } from 'react'
import type { Note } from '../../notes'
import { highlightSegments } from '../../search'
import { routeHash } from '../routes'

export type ListedNote = { note: Note; terms: string[] }

type NoteListProps = { items: ListedNote[]; selectedId: string | undefined }

// The notes as links to open them, with the words that matched the search marked. The title is
// untrusted, so it is rendered as text split into React elements, never as markup (D-14).
export function NoteList({ items, selectedId }: NoteListProps) {
  return (
    <ul className="results" aria-label="Notes">
      {items.map(({ note, terms }) => (
        <li key={note.id}>
          <a href={routeHash({ screen: 'note', id: note.id })} aria-current={note.id === selectedId ? 'page' : undefined}>
            <Highlighted text={note.title} terms={terms} />
          </a>
        </li>
      ))}
    </ul>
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
