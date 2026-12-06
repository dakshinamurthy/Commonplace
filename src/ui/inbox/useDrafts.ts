import { useEffect, useState } from 'react'
import { countNotes, type Draft, listDrafts, readClassifications } from '../../notes'
import { pollClassifications } from './pollClassifications'
import { logFailure } from '../logFailure'

export type DraftsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; drafts: Draft[]; noteCount: number }

const CHANGED = 'commonplace:drafts-changed'

const SELECT = 'commonplace:select-draft'

let pendingSelection: string | undefined

// + New adds a draft from any screen; the Inbox opens on it, whatever it was showing before. The
// id is also kept until an Inbox takes it, because the Inbox may not be on screen yet.
export function selectDraft(id: string): void {
  pendingSelection = id
  window.dispatchEvent(new CustomEvent(SELECT, { detail: id }))
}

// Read without clearing: React's StrictMode runs a state initializer twice in development, and
// a clearing read would hand the second run nothing. The Inbox clears it once it has opened.
export function peekDraftSelection(): string | undefined {
  return pendingSelection
}

export function clearDraftSelection(): void {
  pendingSelection = undefined
}

export function onSelectDraft(listener: (id: string) => void): () => void {
  const handle = (event: Event) => {
    pendingSelection = undefined
    listener(String((event as CustomEvent).detail))
  }
  window.addEventListener(SELECT, handle)
  return () => window.removeEventListener(SELECT, handle)
}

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

  useClassificationPolling(state.status === 'ready' ? state.drafts : undefined)
  return state
}

const POLL_MS = 2000

// While a draft is waiting or classifying, its classification is read every 2 s; the drafts are
// read again once one settles. Polling stops when nothing is busy and on unmount (D-35).
function useClassificationPolling(drafts: Draft[] | undefined): void {
  useEffect(() => {
    if (!drafts) return undefined
    const read = (ids: string[]) =>
      readClassifications(ids).catch((failure: unknown) => {
        logFailure('Could not read the classifications.', failure)
        return {}
      })
    return pollClassifications(drafts, { read, onSettled: notifyDraftsChanged, everyMs: POLL_MS })
  }, [drafts])
}
