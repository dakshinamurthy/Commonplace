import { useCallback, useEffect, useState } from 'react'
import { type LearningSummary, listLearning } from '../../learn/api'
import { logFailure } from '../logFailure'

export type LibraryState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; items: LearningSummary[] }

// Courses and decks are started from Ask & Learn and listed in the Library: a start or an edit
// tells every open list to read again.
const listeners = new Set<() => void>()
// Generation runs in the store after the start answers (DoD 5), so the list is read again every
// 3 s until nothing is generating, as the Repos tab does while indexing.
const POLL_MS = 3000

export function notifyLibraryChanged(): void {
  for (const listener of listeners) listener()
}

export function useLibrary(): LibraryState {
  const [state, setState] = useState<LibraryState>({ status: 'loading' })
  const load = useCallback(() => {
    listLearning().then(
      (items) => setState({ status: 'ready', items }),
      (failure: unknown) => {
        logFailure('Could not list the Library.', failure)
        setState({ status: 'failed' })
      },
    )
  }, [])
  useEffect(() => {
    load()
    listeners.add(load)
    return () => void listeners.delete(load)
  }, [load])
  const generating = state.status === 'ready' && state.items.some((item) => item.state === 'generating')
  useEffect(() => {
    if (!generating) return undefined
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [generating, load])
  return state
}
