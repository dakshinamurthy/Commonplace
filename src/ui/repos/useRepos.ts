import { useCallback, useEffect, useState } from 'react'
import { listRepos, type Repo } from '../../repos/api'
import { logFailure } from '../logFailure'

export type ReposState = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; repos: Repo[] }

// The follow dialog lives in + New, the list in the Repos tab: a follow, refresh or unfollow tells
// every open list to read again.
const listeners = new Set<() => void>()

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
  return state
}
