import type { Note } from '../../notes'
import { routeHash } from '../routes'

// Wireframe 1, "You may already have this". The title is untrusted, so it is text inside a link to
// the note, never markup (D-14). It is a pointer only; Keep and Discard stay as they were.
export function RepeatedHint({ note }: { note: Note }) {
  return (
    <p className="box" role="status">
      You may already have this: <a href={routeHash({ screen: 'note', id: note.id })}>{note.title}</a>
    </p>
  )
}
