import { repoFromUrl, repoId } from '../../repos/repoName'
import { useFollowRepo } from '../repos/useFollowRepo'

// A link draft that is a GitHub repo's page (from + New › URL or a digest in the watched folder)
// takes the repo path, as + New › URL does (2026-12-07 feedback): Follow repo clones it to ask it
// questions, and the draft leaves the inbox. Keep still saves it as a link note instead.
export function FollowRepoOffer({ url, onFollowed }: { url: string; onFollowed: () => Promise<void> }) {
  const repo = repoFromUrl(url)
  const { error, busy, follow } = useFollowRepo(onFollowed)
  if (!repo) return null
  return (
    <div className="offer">
      <p className="hint">This is the GitHub repo {repoId(repo)}. Follow it to ask it questions, or keep it as a link.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void follow(repoId(repo))}>
        {busy ? 'Cloning…' : 'Follow repo'}
      </button>
    </div>
  )
}

export function isRepoLink(url: string | undefined): boolean {
  return Boolean(url && repoFromUrl(url))
}
