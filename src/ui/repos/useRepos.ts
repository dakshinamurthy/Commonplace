import { useCallback, useEffect, useState } from 'react'
import { listRepos, type Repo } from '../../repos/api'
import { logFailure } from '../logFailure'

export type ReposState = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; repos: Repo[] }

// The follow dialog lives in + New, the list in the Repos tab: a follow, refresh or unfollow tells
// every open list to read again.
const listeners = new Set<() => void>()
const POLL_MS = 2000

export function notifyReposChanged(): void {
  for (const listener of listeners) listener()
}

export function useRepos(): ReposState {
  const [state, setState] = useState<ReposState>({ status: 'loading' })
  const load = useCallback(() => {
    listRepos().then(
      (repos) => setState({ status: 'ready', repos }),
      (failure: unknown) => {
        logFailure('Could not list repos.', failure)
        setState({ status: 'failed', message: failure instanceof Error ? failure.message : 'Could not read your repos.' })
      },
    )
  }, [])
  useEffect(() => {
    load()
    listeners.add(load)
    return () => void listeners.delete(load)
  }, [load])
  // Indexing runs on the helper after follow or Refresh answers, so the list is read again every
  // 2 s until no repo is indexing (design, Frontend).
  const indexing = state.status === 'ready' && state.repos.some((repo) => repo.status === 'indexing')
  useEffect(() => {
    if (!indexing) return undefined
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [indexing, load])
  return state
}
