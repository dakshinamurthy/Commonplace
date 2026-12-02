import { useState } from 'react'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { deleteEverything } from './deleteEverything'

export type DeleteAllState =
  | { step: 'idle' }
  // Asked once more before anything is deleted: a single click on "Delete all data" never deletes.
  | { step: 'confirming' }
  | { step: 'deleting' }
  | { step: 'blocked'; message: string }
  | { step: 'failed' }

// The steps of Delete all data (D-24): ask, confirm, delete, then reload to the empty Inbox. A
// blocked delete or a failure leaves the data where it was and says why.
export function useDeleteAll() {
  const [state, setState] = useState<DeleteAllState>({ step: 'idle' })

  async function confirm(): Promise<void> {
    setState({ step: 'deleting' })
    try {
      const result = await deleteEverything()
      if (result.ok) return reloadToEmptyInbox()
      setState({ step: 'blocked', message: result.message })
    } catch (error) {
      logFailure('Could not delete the data.', error)
      setState({ step: 'failed' })
    }
  }

  return {
    state,
    ask: () => setState({ step: 'confirming' }),
    cancel: () => setState({ step: 'idle' }),
    confirm,
  }
}

// The address is reset first, so the reload does not land on a note that no longer exists.
function reloadToEmptyInbox(): void {
  window.location.hash = routeHash({ screen: 'inbox' })
  window.location.reload()
}
