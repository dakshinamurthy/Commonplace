import { useState } from 'react'
import { buildExport } from '../export'
import { logFailure } from './logFailure'

const FILENAME = 'commonplace-export.zip'

// Builds the Markdown zip of every note and hands it to the browser as a download (R-010, D-8).
// Nothing leaves the browser: the file is a local Blob. Shown in the Notes header (wireframe 2) and
// in the storage-full message (D-23), where it is the way out of a full browser.
export function ExportButton({ label }: { label: string }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    setMessage('')
    try {
      const result = await buildExport()
      if (result.ok) download(result.zip)
      else setMessage(result.message)
    } catch (error) {
      logFailure('Could not export the notes.', error)
      setMessage('Could not export your notes.')
    }
    setBusy(false)
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={run}>
        {label}
      </button>
      <span role="status">{message}</span>
    </>
  )
}

function download(zip: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = FILENAME
  link.click()
  // The browser starts reading the Blob after the click, so it is released a little later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
