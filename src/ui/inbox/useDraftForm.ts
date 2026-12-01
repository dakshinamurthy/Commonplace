import { useState } from 'react'
import { discardDraft, type Draft, keepDraft } from '../../notes'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { notifyDraftsChanged } from './useDrafts'

export type DraftValues = { title: string; text: string; tags: string; urls: string }

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// The review form for one draft: what the reviewer typed, and the Keep and Discard actions.
export function useDraftForm(draft: Draft) {
  const [values, setValues] = useState<DraftValues>({
    title: '',
    text: draft.ocrText,
    tags: '',
    urls: draft.urls.join('\n'),
  })
  const [error, setError] = useState<string>()

  async function keep(): Promise<void> {
    setError(undefined)
    const edits = { ...values, tags: values.tags.split(','), urls: values.urls.split('\n') }
    try {
      const result = await keepDraft(draft.id, edits)
      if (result.ok) {
        notifyDraftsChanged()
        window.location.hash = routeHash({ screen: 'note', id: result.noteId })
        return
      }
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

  return { values, setValues, error, keep, discard }
}
