import { useEffect, useRef, useState } from 'react'
import { type ImportInstagramResult, importInstagram } from '../capture'
import { isDemo } from './demoMode'
import { notifyDraftsChanged } from './inbox/useDrafts'
import { logFailure } from './logFailure'
import { routeHash } from './routes'

const FAILED = "Couldn't save the import. Nothing was added."
const DEMO = 'The demo has no store, so it cannot import.'

// + New › Saved on Instagram (instagram-import R-001, R-002, R-008–R-010): pick Instagram's
// "Saved, JSON" export; it is read here and never uploaded (ADR 0009). A refusal stays in the
// dialog; a finished import shows its counts, and Done opens the Inbox.
export function InstagramDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { error, busy, summary, run } = useImport()

  // No close() on cleanup, as in UrlDialog: StrictMode would unmount the dialog at once.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const done = () => {
    window.location.hash = routeHash({ screen: 'you' })
    onClose()
  }

  return (
    <dialog ref={dialog} aria-labelledby="instagram-dialog-title" onClose={onClose} className="dialog">
      <h2 id="instagram-dialog-title">Import saved items from Instagram</h2>
      <p className="hint">
        In Instagram: Accounts Center → Your information and permissions → Download your information → Saved, format JSON. Choose the .zip (or saved_posts.json) here. It is
        read on this device and never uploaded.
      </p>
      {!summary && <FilePicker busy={busy} onFile={(file) => void run(file)} />}
      {error && <p role="alert">{error}</p>}
      {summary && <p role="status">{summary}</p>}
      <div className="dialog-actions">
        {summary ? (
          <button type="button" className="primary" onClick={done}>
            Done
          </button>
        ) : (
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
    </dialog>
  )
}

function FilePicker({ busy, onFile }: { busy: boolean; onFile: (file: File | undefined) => void }) {
  return (
    <div className="field">
      <label htmlFor="instagram-dialog-file">Instagram export</label>
      <input id="instagram-dialog-file" type="file" accept=".zip,.json,application/zip,application/json" disabled={busy || isDemo()} onChange={(event) => onFile(event.target.files?.[0])} />
      {busy && <span className="hint">Importing…</span>}
    </div>
  )
}

// "6 added, 14 already here", plus how many rows couldn't be read (D-12).
export function summaryOf(result: Extract<ImportInstagramResult, { ok: true }>): string {
  const parts = [`${result.added} added`, `${result.skipped} already here`]
  if (result.unreadable > 0) parts.push(`${result.unreadable} not readable`)
  return parts.join(', ')
}

function useImport() {
  const [error, setError] = useState<string>()
  const [summary, setSummary] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function run(file: File | undefined): Promise<void> {
    if (!file || busy) return
    if (isDemo()) return setError(DEMO)
    setBusy(true)
    setError(undefined)
    try {
      const result = await importInstagram(file)
      if (!result.ok) return setError(result.message)
      setSummary(summaryOf(result))
      notifyDraftsChanged()
    } catch (failure) {
      logFailure('Could not import the Instagram export.', failure)
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  return { error, busy, summary, run }
}
