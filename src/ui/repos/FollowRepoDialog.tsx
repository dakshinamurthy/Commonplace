import { useEffect, useRef, useState } from 'react'
import { followRepo } from '../../repos/api'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { notifyReposChanged } from './useRepos'

// + New › Repo: one field for owner/name or a github.com URL. A refusal (private or missing, over
// 200 MB, already followed) shows inside the dialog, which stays open; a follow opens the Repos tab.
export function FollowRepoDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [repo, setRepo] = useState('')
  const { error, busy, follow } = useFollow(onClose)

  // No close() on cleanup, as in UrlDialog: StrictMode's re-run would unmount the dialog at once.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="repo-dialog-title" onClose={onClose} className="dialog">
      <h2 id="repo-dialog-title">Follow a repo</h2>
      <div className="field">
        <label htmlFor="repo-dialog-name">owner/name or GitHub URL</label>
        <input id="repo-dialog-name" value={repo} placeholder="octo-labs/httpkit" autoFocus onChange={(event) => setRepo(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void follow(repo)} />
        <span className="hint">Public repos only, up to 200 MB. Commonplace keeps a copy in ~/.commonplace/repos.</span>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!repo.trim() || busy} onClick={() => void follow(repo)}>
          {busy ? 'Cloning…' : 'Follow'}
        </button>
      </div>
    </dialog>
  )
}

// Follows the repo; on success opens the Repos tab and closes, otherwise keeps the message.
function useFollow(onDone: () => void) {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function follow(repo: string): Promise<void> {
    if (!repo.trim() || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await followRepo(repo.trim())
      notifyReposChanged()
      window.location.hash = routeHash({ screen: 'repos' })
      onDone()
    } catch (failure) {
      logFailure('Could not follow the repo.', failure)
      setError(failure instanceof Error ? failure.message : 'Could not follow this repo.')
    } finally {
      setBusy(false)
    }
  }

  return { error, busy, follow }
}
