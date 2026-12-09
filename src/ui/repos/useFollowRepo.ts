import { useState } from 'react'
import { followRepo } from '../../repos/api'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { notifyReposChanged } from './useRepos'

// Follows a repo and opens the Repos tab, or keeps the helper's refusal (private or missing, over
// 200 MB, already followed) for the caller to show. Used by + New › URL and by a repo link's draft.
export function useFollowRepo(onFollowed: () => void | Promise<void>) {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function follow(repo: string): Promise<void> {
    if (!repo.trim() || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await followRepo(repo.trim())
      notifyReposChanged()
      await onFollowed()
      window.location.hash = routeHash({ screen: 'repos' })
    } catch (failure) {
      logFailure('Could not follow the repo.', failure)
      setError(failure instanceof Error ? failure.message : 'Could not follow this repo.')
    } finally {
      setBusy(false)
    }
  }

  return { error, busy, follow }
}
