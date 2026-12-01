import { useEffect, useState } from 'react'
import { countNotes, type Draft, listDrafts } from '../../notes'
import { logFailure } from '../logFailure'

export type DraftsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; drafts: Draft[]; noteCount: number }

const CHANGED = 'commonplace:drafts-changed'

// Tells every screen showing drafts (the Inbox, and the tab's count) to read them again.
export function notifyDraftsChanged(): void {
  window.dispatchEvent(new Event(CHANGED))
}

// The drafts in storage, newest first, kept current whenever one is added, kept or discarded.
export function useDrafts(): DraftsState {
  const [state, setState] = useState<DraftsState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    function load(): void {
      Promise.all([listDrafts(), countNotes()]).then(
        ([drafts, noteCount]) => {
          if (!cancelled) setState({ status: 'ready', drafts, noteCount })
        },
        (error: unknown) => {
          logFailure('Could not read the drafts.', error)
          if (!cancelled) setState({ status: 'error' })
        },
      )
    }
    load()
    window.addEventListener(CHANGED, load)
    return () => {
      cancelled = true
      window.removeEventListener(CHANGED, load)
    }
  }, [])

  return state
}
