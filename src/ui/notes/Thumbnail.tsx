import { useEffect, useRef, useState } from 'react'

// R-001: a saved screenshot shows small beside the title; the full image opens in a dialog that
// closes on a click or Escape. The image address is the attachment's `blob:` URL (img-src allows it).
export function Thumbnail({ imageUrl }: { imageUrl: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="thumb" aria-label="Open the original screenshot" title="Open the original screenshot" onClick={() => setOpen(true)}>
        <img src={imageUrl} alt="Original screenshot" />
      </button>
      {open && <FullImage imageUrl={imageUrl} onClose={() => setOpen(false)} />}
    </>
  )
}

function FullImage({ imageUrl, onClose }: { imageUrl: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // No close() on cleanup: it fires `close`, which would unmount the dialog under StrictMode.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-label="Original screenshot" className="dialog full-image" onClose={onClose} onClick={onClose}>
      <img className="screenshot" src={imageUrl} alt="Original screenshot" />
      <p className="hint">Click or press Escape to close</p>
    </dialog>
  )
}
