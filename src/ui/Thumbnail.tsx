import { useEffect, useRef, useState } from 'react'

// R-001: a screenshot shows small and fixed in size, on a saved note and (since 2026-12-03, when a
// large upload stretched the draft review) on a draft too. The full image opens in a dialog that
// closes on a click or Escape. The image address is the attachment's `blob:` URL (img-src allows it).
export function Thumbnail({ imageUrl, alt }: { imageUrl: string; alt: string }) {
  const name = `Open the ${alt.toLowerCase()}`
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="thumb" aria-label={name} title={name} onClick={() => setOpen(true)}>
        <img src={imageUrl} alt={alt} />
      </button>
      {open && <FullImage imageUrl={imageUrl} alt={alt} onClose={() => setOpen(false)} />}
    </>
  )
}

function FullImage({ imageUrl, alt, onClose }: { imageUrl: string; alt: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // No close() on cleanup: it fires `close`, which would unmount the dialog under StrictMode.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-label={alt} className="dialog full-image" onClose={onClose} onClick={onClose}>
      <img className="screenshot" src={imageUrl} alt={alt} />
      <p className="hint">Click or press Escape to close</p>
    </dialog>
  )
}
