import { useState } from 'react'
import { deleteNote } from '../../notes'
import { Icon } from '../Icon'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { unindexNote } from './noteSearch'

type Step = { step: 'idle' } | { step: 'confirming' } | { step: 'deleting' } | { step: 'failed'; message: string }

// Delete note: ask, confirm, delete, then go back to the Notes list. The confirm step is part of the
// page, like Delete all data, because a deleted note and its screenshot cannot be brought back.
export function DeleteNote({ id }: { id: string }) {
  const [state, setState] = useState<Step>({ step: 'idle' })

  async function confirm(): Promise<void> {
    setState({ step: 'deleting' })
    try {
      const result = await deleteNote(id)
      if (!result.ok) return setState({ step: 'failed', message: result.message })
      await unindexNote(id)
      window.location.hash = routeHash({ screen: 'notes' })
    } catch (error: unknown) {
      logFailure('Could not delete the note.', error)
      setState({ step: 'failed', message: 'Could not delete the note.' })
    }
  }

  if (state.step === 'idle' || state.step === 'failed') {
    return (
      <>
        <button type="button" className="icon-button" aria-label="Delete note" title="Delete note" onClick={() => setState({ step: 'confirming' })}>
          <Icon name="trash" />
        </button>
        {state.step === 'failed' && <p role="alert">{state.message}</p>}
      </>
    )
  }
  const busy = state.step === 'deleting'
  return (
    <div role="group" aria-label="Confirm delete note">
      <p>This deletes the note, its screenshot and its links, and cannot be undone.</p>
      <button type="button" disabled={busy} onClick={() => void confirm()}>
        Yes, delete note
      </button>
      <button type="button" disabled={busy} onClick={() => setState({ step: 'idle' })} autoFocus>
        Cancel
      </button>
    </div>
  )
}
