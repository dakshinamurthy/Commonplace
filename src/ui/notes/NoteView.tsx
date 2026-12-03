import { useEffect, useState } from 'react'
import { getNote, type Note, removeUrl, sourceOf, type UpdateResult, updateNote } from '../../notes'
import { logFailure } from '../logFailure'
import { NOTE_NOT_FOUND } from '../messages'
import { Icon } from '../Icon'
import { LinkCard } from '../LinkCard'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { DeleteNote } from './DeleteNote'
import { NoteAttributes } from './NoteAttributes'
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
  return (
    <article className="note">
      <div className="note-head">
        {imageUrl && <Thumbnail imageUrl={imageUrl} />}
        <div className="note-head-text">
          <h2>{note.title}</h2>
          <p className="hint">{sourceOf(note) === 'link' ? 'Link' : 'Screenshot'} · captured {new Date(note.capturedAt).toLocaleString()}</p>
        </div>
        <DeleteNote id={note.id} />
      </div>
      <NoteAttributes note={note} onSaved={onSaved} links={<UrlList note={note} onSaved={onSaved} />} />
      <RelatedPanels note={note} />
    </article>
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
      <AddLink note={note} onSaved={onSaved} />
      {error && <p role="alert">{error}</p>}
    </>
  )
}

// R-005: a link added to a saved note, through the same checks as any save (M-7, M-12).
function AddLink({ note, onSaved }: { note: Note; onSaved: (saved: Note) => void }) {
  const [adding, setAdding] = useState(false)
  if (!adding) {
    return (
      <button type="button" className="icon-button" aria-label="Add link" title="Add link" onClick={() => setAdding(true)}>
        <Icon name="plus" />
      </button>
    )
  }
  const save = async (url: string) => {
    const result = await updateNote(note.id, { ...note, urls: [...note.urls, url] })
    if (!result.ok) return result.message
    onSaved(result.note)
    void reindexNote(note.id)
    setAdding(false)
    return undefined
  }
  return <NewLink onSave={save} onCancel={() => setAdding(false)} />
}

function NewLink({ onSave, onCancel }: { onSave: (url: string) => Promise<string | undefined>; onCancel: () => void }) {
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState<string>()
  const submit = async () => setProblem(await onSave(value.trim()))
  return (
    <div className="link-card-edit">
      <input aria-label="New link" value={value} placeholder="https://…" autoFocus onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? void submit() : e.key === 'Escape' && onCancel())} />
      {problem && <span role="alert">{problem}</span>}
    </div>
  )
}
