import { useEffect, useState } from 'react'
import { getNote, type Note, removeUrl, setNoteRead, sourceLabel, type UpdateResult, updateNote } from '../../notes'
import { logFailure } from '../logFailure'
import { ReadToggle } from '../ReadToggle'
import { NOTE_NOT_FOUND } from '../messages'
import { Icon } from '../Icon'
import { LinkCard, type SaveLink } from '../LinkCard'
import { Thumbnail } from '../Thumbnail'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { DeleteNote } from './DeleteNote'
import { NoteAttributes } from './NoteAttributes'
import { PdfDocumentView } from './PdfDocumentView'
import { reindexNote } from './noteSearch'
import { NoteClassification } from './NoteClassification'
import { RelatedPanels } from './RelatedPanels'

type NoteState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; note: Note | undefined }

function useNote(id: string): [NoteState, (saved: Note) => void] {
  const [state, setState] = useState<NoteState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    getNote(id).then(
      (note) => {
        if (cancelled) return
        setState({ status: 'ready', note })
        if (note && !note.read) markRead(note.id, () => !cancelled && setState(shownRead))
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

// Applied to whatever the page shows by then, so a save that landed in between keeps its edits.
function shownRead(state: NoteState): NoteState {
  return state.status === 'ready' && state.note ? { status: 'ready', note: { ...state.note, read: true } } : state
}

// Opening a note marks it read (DoD-2), once, when it loads. The page shows it read only after the
// store has it, so the toggle never claims a state the store does not hold, and Mark unread is not
// offered until the mark has landed (DoD-3). A failed mark leaves it shown unread, and is logged.
function markRead(id: string, onMarked: () => void): void {
  setNoteRead(id, true).then(
    () => {
      onMarked()
      return reindexNote(id)
    },
    (failure: unknown) => logFailure('Could not mark the note read.', failure),
  )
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
        {imageUrl && <Thumbnail imageUrl={imageUrl} alt="Original screenshot" />}
        <div className="note-head-text">
          <h2>{note.title}</h2>
          <p className="hint">{sourceLabel(note)}</p>
        </div>
        <ReadToggle read={note.read} onChange={(read) => changeRead(note, read, onSaved)} />
        <DeleteNote id={note.id} />
      </div>
      <NoteClassification classification={note.classification} prompts={note.prompts} />
      <NoteAttributes note={note} onSaved={onSaved} links={<UrlList note={note} onSaved={onSaved} />} />
      {note.source === 'pdf' && <PdfDocumentView note={note} onSaved={onSaved} />}
      <RelatedPanels note={note} />
    </article>
  )
}

// Only the store's answer decides the toggle's message: once the flag is saved, a failed refresh of
// the list is logged, not reported as a failed mark.
async function changeRead(note: Note, read: boolean, onSaved: (saved: Note) => void): Promise<void> {
  await setNoteRead(note.id, read)
  onSaved({ ...note, read })
  await reindexNote(note.id).catch((failure: unknown) => logFailure('Could not refresh the list.', failure))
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
  const save = (index: number) => (url: string) => apply(() => updateNote(note.id, { ...note, urls: note.urls.map((old, i) => (i === index ? url : old)) }, ['urls']), 'save the link')
  const remove = async (url: string) => setError(await apply(() => removeUrl(note.id, url), 'delete the link'))
  const add = (url: string) => apply(() => updateNote(note.id, { ...note, urls: [...note.urls, url] }, ['urls']), 'add the link')

  return (
    <>
      <ul className="urls" aria-label="URLs">
        {note.urls.map((url, index) => (
          <li key={url}>
            <LinkCard url={url} onSave={save(index)} onDelete={() => void remove(url)} />
          </li>
        ))}
      </ul>
      <AddLink onSave={add} />
      {error && <p role="alert">{error}</p>}
    </>
  )
}

// R-005: a link added to a saved note, saved like a link card (same checks, errors shown, M-7, M-12).
function AddLink({ onSave }: { onSave: SaveLink }) {
  const [adding, setAdding] = useState(false)
  if (!adding) {
    return (
      <button type="button" className="icon-button" aria-label="Add link" title="Add link" onClick={() => setAdding(true)}>
        <Icon name="plus" />
      </button>
    )
  }
  const save: SaveLink = async (url) => {
    const problem = await onSave(url)
    if (problem === undefined) setAdding(false)
    return problem
  }
  return <NewLink onSave={save} onCancel={() => setAdding(false)} />
}

// The check and x match a link card's editor, so a mouse user can save or back out too.
function NewLink({ onSave, onCancel }: { onSave: SaveLink; onCancel: () => void }) {
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState<string>()
  const submit = async () => setProblem(await onSave(value.trim()))
  return (
    <div className="link-card-edit">
      <input aria-label="New link" value={value} placeholder="https://…" autoFocus onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? void submit() : e.key === 'Escape' && onCancel())} />
      <button type="button" className="icon-button" aria-label="Save link" title="Save link" onClick={() => void submit()}>
        <Icon name="check" />
      </button>
      <button type="button" className="icon-button" aria-label="Cancel" title="Cancel" onClick={onCancel}>
        <Icon name="x" />
      </button>
      {problem && <span role="alert">{problem}</span>}
    </div>
  )
}
