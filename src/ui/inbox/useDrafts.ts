import { useEffect, useState } from 'react'
import { countNotes, type Draft, listDrafts } from '../../notes'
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

  return state
}
