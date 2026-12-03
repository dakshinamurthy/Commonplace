import { useState } from 'react'
import { Icon } from '../Icon'
import { type DeleteAllState, useDeleteAll } from './useDeleteAll'

// Settings (wireframe 2): a button in the Notes header that opens the one setting there is, Delete
// all data (D-24, SC-001). The panel is part of the page, so there is no dialog to trap focus.
export function Settings() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="icon-button" aria-label="Settings" title="Settings" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="gear" />
      </button>
      {open && (
        <section className="box settings" aria-label="Settings">
          <DeleteAll />
        </section>
      )}
    </>
  )
}

function DeleteAll() {
  const { state, ask, cancel, confirm } = useDeleteAll()
  if (state.step === 'idle' || state.step === 'failed' || state.step === 'blocked') {
    return (
      <>
        <button type="button" onClick={ask}>
          Delete all data
        </button>
        <Outcome state={state} />
      </>
    )
  }
  return <Confirm busy={state.step === 'deleting'} onConfirm={confirm} onCancel={cancel} />
}

function Outcome({ state }: { state: DeleteAllState }) {
  if (state.step === 'blocked') return <p role="alert">{state.message}, then choose Delete all data again.</p>
  if (state.step === 'failed') return <p role="alert">Could not delete your data.</p>
  return null
}

type ConfirmProps = { busy: boolean; onConfirm: () => void; onCancel: () => void }

function Confirm({ busy, onConfirm, onCancel }: ConfirmProps) {
  return (
    <div role="group" aria-label="Confirm delete all data">
      <p>
        This deletes every draft, note, link and screenshot in this browser, and cannot be undone.
      </p>
      <button type="button" disabled={busy} onClick={onConfirm}>
        Yes, delete everything
      </button>
      <button type="button" disabled={busy} onClick={onCancel} autoFocus>
        Cancel
      </button>
    </div>
  )
}
