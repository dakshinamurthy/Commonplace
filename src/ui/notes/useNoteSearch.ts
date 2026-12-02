import { useEffect, useState } from 'react'
import type { SearchIndex } from '../../search'
import { logFailure } from '../logFailure'
import { loadSearchIndex, onSearchIndexChanged } from './noteSearch'

export type NoteSearchState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; index: SearchIndex }

// The search index for the Notes tab. `index` is the same object after a save, so the state is set
// to a new object each time the index changes, which makes the screen list again.
export function useNoteSearch(): NoteSearchState {
  const [state, setState] = useState<NoteSearchState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    function load(): void {
      loadSearchIndex().then(
        (index) => {
          if (!cancelled) setState({ status: 'ready', index })
        },
        (error: unknown) => {
          logFailure('Could not read the notes.', error)
          if (!cancelled) setState({ status: 'error' })
        },
      )
    }
    load()
    const stopListening = onSearchIndexChanged(load)
    return () => {
      cancelled = true
      stopListening()
    }
  }, [])

  return state
}
