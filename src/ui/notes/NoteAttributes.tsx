import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { type Note, categoryOf, keepCategory, updateNote, withoutCategory } from '../../notes'
import { Icon } from '../Icon'
import { LinkedText } from '../LinkedText'
import { logFailure } from '../logFailure'
import { StorageFull } from '../StorageFull'
import { reindexNote } from './noteSearch'

type Field = 'title' | 'text' | 'tags'
type Saved = (saved: Note) => void

const LABELS: Record<Field, string> = { title: 'Title', text: 'Text', tags: 'Tags' }
const HINTS: Record<Field, string> = {
  title: 'Enter to save · Escape to cancel',
  text: 'Ctrl/⌘+Enter or click away to save · Escape to cancel',
  tags: 'Separated by commas · Enter to save',
}
const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// Note attributes R-002, R-003: the note's fields as label/value rows, the label beside the value.
// Clicking a value (or its pencil) edits that row alone; Enter, Ctrl/⌘+Enter or moving away saves
// through `updateNote`, so every save gets the same checks as before; Escape cancels.
export function NoteAttributes({ note, onSaved, links }: { note: Note; onSaved: Saved; links: ReactNode }) {
  return (
    <dl className="attrs">
      <Attribute field="title" note={note} onSaved={onSaved} />
      {/* A PDF's text is its parts, shown and kept by PdfDocumentView, not edited here. */}
      {note.source !== 'pdf' && <Attribute field="text" note={note} onSaved={onSaved} />}
      <Attribute field="tags" note={note} onSaved={onSaved} />
      {categoryOf(note.tags) && (
        <>
          <dt>Category</dt>
          <dd className="attr-static">{categoryOf(note.tags)}</dd>
        </>
      )}
      <dt>Links</dt>
      <dd>{links}</dd>
      <dt>Captured</dt>
      <dd className="attr-static">{new Date(note.capturedAt).toLocaleString()}</dd>
    </dl>
  )
}

function Attribute({ field, note, onSaved }: { field: Field; note: Note; onSaved: Saved }) {
  const [editing, setEditing] = useState(false)
  const pencil = usePencilFocus(editing)
  const finish = (saved?: Note) => {
    if (saved) onSaved(saved)
    setEditing(false)
  }
  // A click on a link in the text follows the link; anywhere else on the value starts editing.
  const startUnlessLink = (target: EventTarget) => {
    if ((target as HTMLElement).closest('a') === null) setEditing(true)
  }
  return (
    <>
      <dt>{LABELS[field]}</dt>
      <dd>
        {editing ? (
          <AttributeEditor field={field} note={note} onDone={(saved) => finish(saved)} />
        ) : (
          <div className="attr-show">
            <div className="attr-value" onClick={(event) => startUnlessLink(event.target)}>
              {shown(field, note)}
            </div>
            <button type="button" className="icon-button" ref={pencil} aria-label={`Edit ${LABELS[field].toLowerCase()}`} title={`Edit ${LABELS[field].toLowerCase()}`} onClick={() => setEditing(true)}>
              <Icon name="pencil" />
            </button>
          </div>
        )}
      </dd>
    </>
  )
}

// When an edit ends with Enter or Escape, focus would drop to the page; put it back on the pencil
// so keyboard users keep their place. A click elsewhere already moved focus, so it is left there.
function usePencilFocus(editing: boolean) {
  const pencil = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  useEffect(() => {
    const focusLost = document.activeElement === null || document.activeElement === document.body
    if (wasEditing.current && !editing && focusLost) pencil.current?.focus()
    wasEditing.current = editing
  }, [editing])
  return pencil
}

function shown(field: Field, note: Note): ReactNode {
  if (field === 'title') return note.title
  if (field === 'text') return note.text ? <p className="note-text"><LinkedText text={note.text} /></p> : <span className="hint">No text</span>
  const tags = withoutCategory(note.tags)
  if (tags.length === 0) return <span className="hint">No tags</span>
  return (
    <ul className="chips" aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>{tag}</li>
      ))}
    </ul>
  )
}

function initial(field: Field, note: Note): string {
  return field === 'tags' ? withoutCategory(note.tags).join(', ') : note[field]
}

function AttributeEditor({ field, note, onDone }: { field: Field; note: Note; onDone: (saved?: Note) => void }) {
  const [value, setValue] = useState(() => initial(field, note))
  const { problem, save } = useSaveAttribute(field, note, onDone)
  const cancelled = useRef(false)
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      cancelled.current = true
      onDone()
      return
    }
    const saves = field === 'text' ? event.key === 'Enter' && (event.ctrlKey || event.metaKey) : event.key === 'Enter'
    if (!saves) return
    event.preventDefault()
    void save(value)
  }
  // Moving focus away saves (design D-3), unless Escape already cancelled.
  const onBlur = () => {
    if (!cancelled.current) void save(value)
  }
  const props = { 'aria-label': LABELS[field], value, autoFocus: true, onKeyDown: onKey, onBlur }
  return (
    <div className="attr-edit">
      {field === 'text' ? <textarea rows={5} {...props} onChange={(e) => setValue(e.target.value)} /> : <input type="text" {...props} onChange={(e) => setValue(e.target.value)} />}
      <span className="hint">{HINTS[field]}</span>
      {problem === 'storage-full' ? <StorageFull /> : problem && <p role="alert">{problem}</p>}
    </div>
  )
}

// Checks one field against the whole note, exactly as before (M-12), and saves only that field. An empty
// title is refused here, since `notes` would otherwise save it as "Untitled".
function useSaveAttribute(field: Field, note: Note, onDone: (saved?: Note) => void) {
  const [problem, setProblem] = useState<string>()
  const busy = useRef(false)
  async function save(value: string): Promise<void> {
    if (busy.current) return
    if (field === 'title' && !value.trim()) return setProblem('A note needs a title.')
    if (value === initial(field, note)) return onDone()
    busy.current = true
    try {
      const fields = { title: note.title, text: note.text, tags: note.tags, urls: note.urls }
      const result = await updateNote(note.id, { ...fields, [field]: field === 'tags' ? keepCategory(note.tags, value.split(',')) : value }, [field])
      if (!result.ok) return setProblem(result.reason === 'storage-full' ? 'storage-full' : result.message)
      void reindexNote(note.id)
      onDone(result.note)
    } catch (failure) {
      logFailure('Could not save the note.', failure)
      setProblem(FAILED)
    } finally {
      busy.current = false
    }
  }
  return { problem, save }
}
