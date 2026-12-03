import { useEffect, useRef, useState } from 'react'
import { addLink } from '../capture'
import { isDemo } from './demoMode'
import { notifyDraftsChanged, selectDraft } from './inbox/useDrafts'
import { logFailure } from './logFailure'
import { routeHash } from './routes'

const FAILED = 'Could not add this link. Please try again.'

// + New › URL (R-003): one Link field. A refusal is shown inside the dialog, which stays open; a
// good link closes it and opens its draft in the Inbox, where the title arrives when fetched.
export function UrlDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [link, setLink] = useState('')
  const { error, busy, add } = useAddLink(onClose)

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
        <input id="url-dialog-link" value={link} placeholder="https://…" autoFocus onChange={(event) => setLink(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void add(link)} />
        <span className="hint">A page, post or video. Home pages like x.com are refused.</span>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!link.trim() || busy} onClick={() => void add(link)}>
          Add
        </button>
      </div>
    </dialog>
  )
}

// Adds the link as a draft; on success opens it in the Inbox and closes, otherwise keeps the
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
      window.location.hash = routeHash({ screen: 'inbox' })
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
