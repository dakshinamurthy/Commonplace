import type { Note } from '../../notes'
import { StorageFull } from '../StorageFull'
import { TextField } from '../TextField'
import { useNoteForm } from './useNoteForm'

type NoteEditorProps = { note: Note; onSaved: (saved: Note) => void; onCancel: () => void }

// Edits a kept note's title, text, tags and URLs. Everything is plain text in form fields (D-14);
// a limit or unsafe-URL refusal from `notes` is shown in full and nothing is saved (M-12).
export function NoteEditor({ note, onSaved, onCancel }: NoteEditorProps) {
  const { values, setField, error, storageFull, save } = useNoteForm(note, onSaved)
  return (
    <div className="fields">
      <TextField label="Title" value={values.title} onChange={(value) => setField('title', value)} />
      <TextField label="Text" value={values.text} onChange={(value) => setField('text', value)} rows={6} />
      <TextField label="Tags" value={values.tags} onChange={(value) => setField('tags', value)} hint="Separated by commas" />
      <TextField label="URLs" value={values.urls} onChange={(value) => setField('urls', value)} rows={2} hint="One per line, http or https" />
      {error && <p role="alert">{error}</p>}
      {storageFull && <StorageFull />}
      <button type="button" className="primary" onClick={save}>
        Save
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
