import { useEffect, useRef, useState } from 'react'
import { getNote, type Note } from '../../notes'
import { logFailure } from '../logFailure'
import { NOTE_NOT_FOUND } from '../messages'
import { SafeLink } from '../SafeLink'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { WorthWatching } from '../watch/WorthWatching'
import { NoteEditor } from './NoteEditor'
import { RelatedPanels } from './RelatedPanels'

type NoteState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; note: Note | undefined }

function useNote(id: string): [NoteState, (saved: Note) => void] {
  const [state, setState] = useState<NoteState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    getNote(id).then(
      (note) => {
        if (!cancelled) setState({ status: 'ready', note })
      },
      (error: unknown) => {
        logFailure('Could not read the note.', error)
        if (!cancelled) setState({ status: 'error' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id])

  return [state, (note) => setState({ status: 'ready', note })]
}

// A kept note. Title, text, tags and URLs are untrusted, so they are rendered as text, and a URL
// becomes a link only after `safeHttpUrl` accepts it (D-14, M-7).
export function NoteView({ id }: { id: string }) {
  const [state, replaceNote] = useNote(id)
  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error' || !state.note) return <p role="alert">{NOTE_NOT_FOUND}</p>
  return <NoteBody note={state.note} onSaved={replaceNote} />
}

function NoteBody({ note, onSaved }: { note: Note; onSaved: (saved: Note) => void }) {
  const imageUrl = useAttachmentUrl(note.attachmentId)
  const [editing, setEditing] = useState(false)
  const editButton = useEditButtonFocus(editing)
  return (
    <article className="note">
      {editing ? <h2>Edit note</h2> : <NoteHeader note={note} editButton={editButton} onEdit={() => setEditing(true)} />}
      {imageUrl && <img className="screenshot" src={imageUrl} alt="Original screenshot" />}
      {editing ? (
        <NoteEditor
          note={note}
          onSaved={(saved) => {
            onSaved(saved)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <NoteContent note={note} />
      )}
      {!editing && <RelatedPanels note={note} />}
      {!editing && <WorthWatching note={note} onSaved={onSaved} />}
    </article>
  )
}

// Once editing ends, focus goes back to the Edit button so keyboard users keep their place.
function useEditButtonFocus(editing: boolean) {
  const button = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  useEffect(() => {
    if (wasEditing.current && !editing) button.current?.focus()
    wasEditing.current = editing
  }, [editing])
  return button
}

type NoteHeaderProps = { note: Note; editButton: React.RefObject<HTMLButtonElement>; onEdit: () => void }

function NoteHeader({ note, editButton, onEdit }: NoteHeaderProps) {
  return (
    <>
      <h2>{note.title}</h2>
      <button type="button" ref={editButton} onClick={onEdit}>
        Edit
      </button>
      <p className="hint">
        Captured {new Date(note.capturedAt).toLocaleString()}
        {note.tags.length > 0 && ` · Tags: ${note.tags.join(', ')}`}
      </p>
    </>
  )
}

function NoteContent({ note }: { note: Note }) {
  return (
    <>
      <p className="note-text">{note.text}</p>
      <ul className="urls" aria-label="URLs">
        {note.urls.map((url) => (
          <li key={url}>
            <SafeLink url={url} />
          </li>
        ))}
      </ul>
    </>
  )
}
