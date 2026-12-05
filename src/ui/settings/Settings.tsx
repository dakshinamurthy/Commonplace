import { HeaderMenu } from '../HeaderMenu'
import { type DeleteAllState, useDeleteAll } from './useDeleteAll'

// Settings: a gear at the right of the title row on every screen (moved from the Notes header on
// 2026-12-03, at the user's request) that opens the one setting there is, Delete all data (D-24,
// SC-001). It is a HeaderMenu, like +; the panel is not a dialog, so no focus trap.
export function Settings() {
  return (
    <HeaderMenu icon="gear" label="Settings">
      {() => (
        <section className="box settings" aria-label="Settings">
          <DeleteAll />
        </section>
      )}
    </HeaderMenu>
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
        This deletes every draft, note, link and screenshot in the store, and every recipe, run and document in ~/.commonplace on this computer, and turns off every recipe schedule. It cannot be undone.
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
