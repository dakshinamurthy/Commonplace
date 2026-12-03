import { useEffect, useRef, useState } from 'react'
import { getNote, type Note, removeUrl, type UpdateResult, updateNote } from '../../notes'
import { LinkedText } from '../LinkedText'
import { logFailure } from '../logFailure'
import { NOTE_NOT_FOUND } from '../messages'
import { Icon } from '../Icon'
import { LinkCard } from '../LinkCard'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { DeleteNote } from './DeleteNote'
import { NoteEditor } from './NoteEditor'
import { reindexNote } from './noteSearch'
import { RelatedPanels } from './RelatedPanels'
import { Thumbnail } from './Thumbnail'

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
      {imageUrl && <Thumbnail imageUrl={imageUrl} />}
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
        <NoteContent note={note} onSaved={onSaved} />
      )}
      {!editing && <RelatedPanels note={note} />}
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
      <div className="note-head">
        <h2>{note.title}</h2>
        <button type="button" className="icon-button" ref={editButton} aria-label="Edit note" title="Edit note" onClick={onEdit}>
          <Icon name="pencil" />
        </button>
        <DeleteNote id={note.id} />
      </div>
      <p className="hint">
        Captured {new Date(note.capturedAt).toLocaleString()}
        {note.tags.length > 0 && ` · Tags: ${note.tags.join(', ')}`}
      </p>
    </>
  )
}

function NoteContent({ note, onSaved }: { note: Note; onSaved: (saved: Note) => void }) {
  return (
    <>
      <p className="note-text">
        <LinkedText text={note.text} />
      </p>
      <UrlList note={note} onSaved={onSaved} />
    </>
  )
}

// Each link as a card (R-007). Editing or deleting one saves the note at once, through the same
// checks as any note save, and the search index follows.
function UrlList({ note, onSaved }: { note: Note; onSaved: (saved: Note) => void }) {
  const [error, setError] = useState<string>()

  async function apply(change: () => Promise<UpdateResult>, what: string): Promise<string | undefined> {
    try {
      const result = await change()
      if (!result.ok) return result.message
      setError(undefined)
      onSaved(result.note)
      await reindexNote(note.id)
      return undefined
    } catch (failure: unknown) {
      logFailure(`Could not ${what}.`, failure)
      return `Could not ${what}.`
    }
  }
  const save = (index: number) => (url: string) => apply(() => updateNote(note.id, { ...note, urls: note.urls.map((old, i) => (i === index ? url : old)) }), 'save the link')
  const remove = async (url: string) => setError(await apply(() => removeUrl(note.id, url), 'delete the link'))

  return (
    <>
      <ul className="urls" aria-label="URLs">
        {note.urls.map((url, index) => (
          <li key={url}>
            <LinkCard url={url} onSave={save(index)} onDelete={() => void remove(url)} />
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
