import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from 'react'
import { isDemo, UPLOAD_DISABLED_MESSAGE } from './demoMode'
import { discardDraft } from '../capture'
import { logFailure } from './logFailure'
import { storeUpload } from './inbox/useUpload'
import { routeHash } from './routes'
import { StorageFull } from './StorageFull'
import { type UploadProgress, UploadStatus } from './UploadStatus'

const LINK_DROPPED = 'That is a link. Use + › URL to add it.'

// + New › Upload (R-002): choose, drop or paste one screenshot, then Upload. Upload stays disabled
// until there is a file; a refusal is shown here and the dialog stays open. It stays open while the
// text is read and classified, then opens the draft or says Ignored (R-009, R-012, D-4); Cancel
// then discards the draft. The demo has no OCR, so the control is disabled with the reason (D-6, D-13).
export function UploadDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<File>()
  const { problem, setProblem, busy, progress, upload, cancel, reset } = useStoreUpload(onClose)

  // No close() on cleanup: it fires `close`, which would unmount the dialog under StrictMode.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const choose = (chosen: File | undefined) => {
    reset()
    setFile(chosen)
  }
  // Closing the dialog any way while it waits (Cancel, Escape) discards the draft.
  const close = () => void cancel().then(onClose)
  return (
    <dialog ref={dialog} aria-labelledby="upload-dialog-title" onClose={close} className="dialog">
      <h2 id="upload-dialog-title">Upload a screenshot</h2>
      <DropZone onFile={choose} onLink={() => setProblem({ message: LINK_DROPPED, storageFull: false })} />
      {file && <p className="hint">Chosen: {file.name}</p>}
      {problem?.storageFull ? <StorageFull /> : problem && <p role="alert">{problem.message}</p>}
      {file && <UploadStatus progress={progress} fileName={file.name} />}
      <div className="dialog-actions">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!file || busy || isDemo()} onClick={() => file && void upload(file)}>
          Upload
        </button>
      </div>
    </dialog>
  )
}

type DropZoneProps = { onFile: (file: File | undefined) => void; onLink: () => void }

// A dropped or pasted image is the file; dropped text is a link, which belongs in + New › URL.
function DropZone({ onFile, onLink }: DropZoneProps) {
  const [over, setOver] = useState(false)
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    const dropped = event.dataTransfer.files[0]
    return dropped ? onFile(dropped) : onLink()
  }
  const paste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.files[0]
    if (pasted) onFile(pasted)
  }
  return (
    <div className={over ? 'drop-zone over' : 'drop-zone'} onDragOver={(event) => (event.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={drop} onPaste={paste}>
      <label>
        <span>Upload screenshot</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={isDemo()} onChange={(event) => onFile(event.target.files?.[0])} />
      </label>
      <p className="hint">{isDemo() ? UPLOAD_DISABLED_MESSAGE : 'Drop or paste a screenshot here. PNG, JPEG or WebP, up to 10 MB.'}</p>
    </div>
  )
}

type Problem = { message: string; storageFull: boolean }

function useStoreUpload(onDone: () => void) {
  const [problem, setProblem] = useState<Problem>()
  const [progress, setProgress] = useState<UploadProgress>()
  const waitingFor = useRef<string>()
  async function upload(file: File): Promise<void> {
    setProblem(undefined)
    setProgress({ phase: 'reading' })
    const stored = (draftId: string) => (waitingFor.current = draftId)
    const outcome = await storeUpload(file, stored, () => waitingFor.current && setProgress({ phase: 'classifying' }))
    const cancelled = waitingFor.current === undefined
    waitingFor.current = undefined
    if (!outcome.ok) return (setProgress(undefined), setProblem(outcome))
    if (cancelled || outcome.reading.status === 'gone') return
    if (outcome.reading.status === 'ignored') return setProgress({ phase: 'ignored', reason: outcome.reading.reason })
    window.location.hash = routeHash({ screen: 'you' })
    onDone()
  }
  // Cancel while waiting discards the draft and its image; a late answer then finds it gone.
  async function cancel(): Promise<void> {
    const draftId = waitingFor.current
    waitingFor.current = undefined
    if (draftId) await discardDraft(draftId).catch((failure: unknown) => logFailure('Could not discard the cancelled upload.', failure))
  }
  const reset = () => (setProblem(undefined), setProgress(undefined))
  const busy = progress?.phase === 'reading' || progress?.phase === 'classifying'
  return { problem, setProblem, busy, progress, upload, cancel, reset }
}
