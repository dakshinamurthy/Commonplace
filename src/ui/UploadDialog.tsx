import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from 'react'
import { isDemo, UPLOAD_DISABLED_MESSAGE } from './demoMode'
import { storeUpload } from './inbox/useUpload'
import { routeHash } from './routes'
import { StorageFull } from './StorageFull'

const LINK_DROPPED = 'That is a link. Use + › URL to add it.'

// + New › Upload (R-002): choose, drop or paste one screenshot or PDF (pdf-ingest spike), then Upload. Upload stays disabled
// until there is a file; a refusal is shown here and the dialog stays open. The demo has no OCR, so
// the control is disabled with the reason (D-6, D-13).
export function UploadDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<File>()
  const { problem, setProblem, busy, upload } = useStoreUpload(onClose)

  // No close() on cleanup: it fires `close`, which would unmount the dialog under StrictMode.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const choose = (chosen: File | undefined) => {
    setProblem(undefined)
    setFile(chosen)
  }
  return (
    <dialog ref={dialog} aria-labelledby="upload-dialog-title" onClose={onClose} className="dialog">
      <h2 id="upload-dialog-title">Upload a screenshot or PDF</h2>
      <DropZone onFile={choose} onLink={() => setProblem({ message: LINK_DROPPED, storageFull: false })} />
      {file && <p className="hint">Chosen: {file.name}</p>}
      {problem?.storageFull ? <StorageFull /> : problem && <p role="alert">{problem.message}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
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

// A dropped or pasted image or PDF is the file; dropped text is a link, which belongs in + New › URL.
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
        <span>Upload screenshot or PDF</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={isDemo()} onChange={(event) => onFile(event.target.files?.[0])} />
      </label>
      <p className="hint">{isDemo() ? UPLOAD_DISABLED_MESSAGE : 'Drop or paste a screenshot or PDF here. PNG, JPEG or WebP up to 10 MB, or a PDF of any size.'}</p>
    </div>
  )
}

type Problem = { message: string; storageFull: boolean }

function useStoreUpload(onDone: () => void) {
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  async function upload(file: File): Promise<void> {
    setBusy(true)
    const outcome = await storeUpload(file)
    setBusy(false)
    if (!outcome.ok) return setProblem(outcome)
    window.location.hash = routeHash(outcome.pdfNoteId ? { screen: 'note', id: outcome.pdfNoteId } : { screen: 'you' })
    onDone()
  }
  return { problem, setProblem, busy, upload }
}
