import { useEffect, useRef, useState } from 'react'
import { addLink } from '../capture'
import { repoFromUrl } from '../repos/repoName'
import { isDemo } from './demoMode'
import { notifyDraftsChanged, selectDraft } from './inbox/useDrafts'
import { logFailure } from './logFailure'
import { useFollowRepo } from './repos/useFollowRepo'
import { routeHash } from './routes'
import { SelectField } from './SelectField'

const FAILED = 'Could not add this link. Please try again.'

// What the link is: a page saved as a link note, or a GitHub repo to follow and ask (issue #33).
// One dialog for both, told apart by Type (2026-12-07 feedback: URL and Repo were two menu rows).
type Kind = 'page' | 'repo'
const KINDS = [
  { value: 'page', label: 'Page, post or video' },
  { value: 'repo', label: 'GitHub repo to follow' },
] as const
const HINTS: Record<Kind, string> = {
  page: 'Home pages like x.com are refused.',
  repo: 'A github.com URL or owner/name. Public repos only, up to 200 MB. Commonplace keeps a copy in ~/.commonplace/repos.',
}

// + New › URL (R-003): a Link field and its Type. A github.com repo link picks "GitHub repo" by
// itself, until the user picks a Type. A refusal is shown inside the dialog, which stays open; a
// page opens its draft in You, where the title arrives when fetched, and a repo opens Repos.
export function UrlDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [link, setLink] = useState('')
  const [chosenKind, setChosenKind] = useState<Kind>()
  const kind = chosenKind ?? (repoFromUrl(link) ? 'repo' : 'page')
  const page = useAddLink(onClose)
  const repo = useFollowRepo(onClose)
  const { error, busy } = kind === 'repo' ? repo : page
  const submit = () => void (kind === 'repo' ? repo.follow(link) : page.add(link))

  // No close() on cleanup: it fires `close`, which would unmount the dialog the moment React's
  // StrictMode re-runs this effect. Removing the element closes it anyway.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="url-dialog-title" onClose={onClose} className="dialog">
      <h2 id="url-dialog-title">Add a URL</h2>
      <div className="field">
        <label htmlFor="url-dialog-link">Link</label>
        <input id="url-dialog-link" value={link} placeholder="https://…" autoFocus onChange={(event) => setLink(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && submit()} />
      </div>
      <SelectField label="Type" value={kind} options={KINDS} onChange={(value) => setChosenKind(value as Kind)} />
      <p className="hint">{HINTS[kind]}</p>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!link.trim() || busy} onClick={submit}>
          {kind === 'page' ? 'Add' : busy ? 'Cloning…' : 'Follow'}
        </button>
      </div>
    </dialog>
  )
}

// Adds the link as a draft; on success opens it in You and closes, otherwise keeps the
// message for the dialog. The draft is read again once its title has been fetched.
function useAddLink(onDone: () => void) {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function add(link: string): Promise<void> {
    if (!link.trim() || busy) return
    setBusy(true)
    try {
      // The demo has no endpoint and its CSP closes the network, so it asks for nothing (D-6).
      const result = await addLink(link, isDemo() ? noFetch : undefined)
      if (!result.ok) return setError(result.message)
      selectDraft(result.draftId)
      notifyDraftsChanged()
      void result.fetchDone.then(notifyDraftsChanged)
      window.location.hash = routeHash({ screen: 'you' })
      onDone()
    } catch (failure) {
      logFailure('Could not add the link.', failure)
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  return { error, busy, add }
}

const noFetch = async () => ({ ok: false as const })
