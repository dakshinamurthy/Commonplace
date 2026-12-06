import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react'
import { discardDraft } from '../../capture'
import { type Draft, keepCategory, type NoteEdits, keepDraft, retryClassifying, withoutCategory } from '../../notes'
import { logFailure } from '../logFailure'
import { reindexNote } from '../notes/noteSearch'
import { routeHash } from '../routes'
import { notifyDraftsChanged } from './useDrafts'

export type DraftValues = { title: string; text: string; tags: string; urls: string }

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// The review form for one draft: what the reviewer typed, and the Keep and Discard actions. The
// text and URLs start from what OCR found; a link's title and text from what its page said.
export function useDraftForm(draft: Draft) {
  const [values, setValues] = useState<DraftValues>(() => ocrValues(draft))
  const [error, setError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)
  const setField = useOcrFill(draft, setValues)

  async function keep(asPrompts = false): Promise<void> {
    setError(undefined)
    setStorageFull(false)
    try {
      const result = await keepDraft(draft.id, noteEdits(draft, values), asPrompts)
      if (result.ok) {
        return openKeptNote(result.noteId)
      }
      // Nothing is reloaded or cleared: the form and the draft stay as they are (D-23).
      if (result.reason === 'storage-full') return setStorageFull(true)
      setError(result.message)
      if (result.reason === 'missing') notifyDraftsChanged()
    } catch (failure) {
      logFailure('Could not keep the draft.', failure)
      setError(FAILED)
    }
  }

  async function discard(): Promise<void> {
    setError(undefined)
    try {
      await discardDraft(draft.id)
      notifyDraftsChanged()
    } catch (failure) {
      logFailure('Could not discard the draft.', failure)
      setError(FAILED)
    }
  }

  return { values, setField, error, storageFull, keep, discard, edits: () => noteEdits(draft, values), retry: () => retryWithText(draft.id, values.text, setError) }
}

// A category tag is read-only (instagram-import D-8): what was typed, plus the draft's own.
function noteEdits(draft: Draft, values: DraftValues): NoteEdits {
  return { ...values, tags: keepCategory(draft.tags, values.tags.split(',')), urls: values.urls.split('\n') }
}

// Retry classifies the Text as it is now, so a corrected misread counts (R-007).
async function retryWithText(draftId: string, text: string, setError: (error: string | undefined) => void): Promise<void> {
  setError(undefined)
  try {
    await retryClassifying(draftId, text)
    notifyDraftsChanged()
  } catch (failure) {
    logFailure('Could not ask Claude to classify the screenshot again.', failure)
    setError(FAILED)
  }
}

// After Keep: the search index learns of the note (D-5), the Inbox drops the draft, and the note opens.
export function openKeptNote(noteId: string): void {
  void reindexNote(noteId)
  notifyDraftsChanged()
  window.location.hash = routeHash({ screen: 'note', id: noteId })
}

// Claude's tags arrive with its title and classification, after OCR (D-20).
function ocrValues(draft: Draft): DraftValues {
  return { title: draft.title ?? '', text: draft.ocrText, tags: withoutCategory(draft.tags).join(', '), urls: draft.urls.join('\n') }
}

// OCR or a link's fetch may finish while the reviewer is already typing. This returns the field
// setter that remembers which fields they touched, and fills in the found values only into the others.
function useOcrFill(draft: Draft, setValues: Dispatch<SetStateAction<DraftValues>>) {
  const edited = useRef(new Set<keyof DraftValues>())

  useEffect(() => {
    const fromOcr = ocrValues(draft)
    setValues((current) => ({
      ...current,
      title: edited.current.has('title') ? current.title : fromOcr.title,
      text: edited.current.has('text') ? current.text : fromOcr.text,
      urls: edited.current.has('urls') ? current.urls : fromOcr.urls,
      tags: edited.current.has('tags') ? current.tags : fromOcr.tags,
    }))
  }, [draft, setValues])

  return (field: keyof DraftValues, value: string): void => {
    edited.current.add(field)
    setValues((current) => ({ ...current, [field]: value }))
  }
}
