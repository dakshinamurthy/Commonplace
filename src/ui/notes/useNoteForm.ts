import { useState } from 'react'
import { type Note, updateNote } from '../../notes'
import { logFailure } from '../logFailure'
import { reindexNote } from './noteSearch'

export type NoteValues = { title: string; text: string; tags: string; urls: string }

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// The edit form for one kept note: what the user typed, and Save. Tags are typed separated by
// commas and URLs one per line, the same as in the draft review. Nothing reaches the note unless
// `updateNote` accepts it, so a refusal leaves the saved note as it was.
export function useNoteForm(note: Note, onSaved: (saved: Note) => void) {
  const [values, setValues] = useState<NoteValues>({
    title: note.title,
    text: note.text,
    tags: note.tags.join(', '),
    urls: note.urls.join('\n'),
  })
  const [error, setError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)

  function setField(field: keyof NoteValues, value: string): void {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function save(): Promise<void> {
    setError(undefined)
    setStorageFull(false)
    const edits = { ...values, tags: values.tags.split(','), urls: values.urls.split('\n') }
    try {
      const result = await updateNote(note.id, edits)
      if (result.ok) {
        void reindexNote(note.id)
        onSaved(result.note)
      }
      else if (result.reason === 'storage-full') setStorageFull(true)
      else setError(result.message)
    } catch (failure) {
      logFailure('Could not save the note.', failure)
      setError(FAILED)
    }
  }

  return { values, setField, error, storageFull, save }
}
