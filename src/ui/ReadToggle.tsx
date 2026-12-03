import { useState } from 'react'
import { Icon } from './Icon'
import { logFailure } from './logFailure'

type ReadToggleProps = { read: boolean; onChange: (read: boolean) => Promise<void> }

// Mark read / Mark unread (read-unread DoD-3): one icon button in the item's header, named for what
// it will do. A failed save is said on screen and the flag stays as it was.
export function ReadToggle({ read, onChange }: ReadToggleProps) {
  const [failed, setFailed] = useState(false)
  const label = read ? 'Mark unread' : 'Mark read'
  async function toggle(): Promise<void> {
    setFailed(false)
    try {
      await onChange(!read)
    } catch (failure) {
      logFailure(`Could not ${label.toLowerCase()}.`, failure)
      setFailed(true)
    }
  }
  return (
    <>
      <button type="button" className="icon-button" aria-label={label} title={label} onClick={() => void toggle()}>
        <Icon name={read ? 'mail' : 'mailOpen'} />
      </button>
      {failed && <p role="alert">Could not {label.toLowerCase()}.</p>}
    </>
  )
}
