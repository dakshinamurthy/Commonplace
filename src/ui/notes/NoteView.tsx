import { useEffect, useState } from 'react'
import { getNote, type Note, safeHttpUrl } from '../../notes'
import { logFailure } from '../logFailure'
import { useAttachmentUrl } from '../useAttachmentUrl'

type NoteState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; note: Note | undefined }

function useNote(id: string): NoteState {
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

  return state
}

// A kept note. Title, text, tags and URLs are untrusted, so they are rendered as text, and a URL
// becomes a link only after `safeHttpUrl` accepts it (D-14, M-7).
export function NoteView({ id }: { id: string }) {
  const state = useNote(id)
  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not open this note.</p>
  if (!state.note) return <p>This note does not exist.</p>
  return <NoteBody note={state.note} />
}

function NoteBody({ note }: { note: Note }) {
  const imageUrl = useAttachmentUrl(note.attachmentId)
  return (
    <article className="note">
      <h2>{note.title}</h2>
      <p className="hint">
        Captured {new Date(note.capturedAt).toLocaleString()}
        {note.tags.length > 0 && ` · Tags: ${note.tags.join(', ')}`}
      </p>
      {imageUrl && <img className="screenshot" src={imageUrl} alt="Original screenshot" />}
      <p className="note-text">{note.text}</p>
      <ul className="urls">
        {note.urls.map((url) => (
          <li key={url}>
            <NoteLink url={url} />
          </li>
        ))}
      </ul>
    </article>
  )
}

function NoteLink({ url }: { url: string }) {
  const href = safeHttpUrl(url)
  if (!href) return <span>{url}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {url}
    </a>
  )
}
