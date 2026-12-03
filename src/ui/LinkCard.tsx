import { useState } from 'react'
import { Icon } from './Icon'
import { SafeLink } from './SafeLink'

// What saving an edited address answers: nothing when it worked, else the message to show.
export type SaveLink = (url: string) => Promise<string | undefined>

type LinkCardProps = { url: string; onSave: SaveLink; onDelete: () => void }

// One link as a bordered card (URL notes R-007): its site, the address as a link, and pencil and
// bin. The pencil edits the address in place; Enter or the check saves, Escape or the x goes back.
export function LinkCard({ url, onSave, onDelete }: LinkCardProps) {
  const [editing, setEditing] = useState(false)
  return (
    <div className="link-card">
      <span className="link-card-site" aria-hidden="true">
        {siteOf(url).charAt(0).toUpperCase()}
      </span>
      {editing ? (
        <LinkEditor url={url} onSave={onSave} onDone={() => setEditing(false)} />
      ) : (
        <>
          <span className="link-card-text">
            <span className="link-card-host">{siteOf(url)}</span>
            <SafeLink url={url} />
          </span>
          <button type="button" className="icon-button" aria-label={`Edit link ${url}`} title="Edit link" onClick={() => setEditing(true)}>
            <Icon name="pencil" />
          </button>
          <button type="button" className="icon-button" aria-label={`Delete link ${url}`} title="Delete link" onClick={onDelete}>
            <Icon name="trash" />
          </button>
        </>
      )}
    </div>
  )
}

function LinkEditor({ url, onSave, onDone }: { url: string; onSave: SaveLink; onDone: () => void }) {
  const [value, setValue] = useState(url)
  const [error, setError] = useState<string>()
  async function save(): Promise<void> {
    const problem = await onSave(value.trim())
    if (problem) return setError(problem)
    onDone()
  }
  return (
    <span className="link-card-edit">
      <input aria-label="Link address" value={value} autoFocus onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => (event.key === 'Enter' ? void save() : event.key === 'Escape' && onDone())} />
      <button type="button" className="icon-button" aria-label="Save link" title="Save link" onClick={() => void save()}>
        <Icon name="check" />
      </button>
      <button type="button" className="icon-button" aria-label="Cancel" title="Cancel" onClick={onDone}>
        <Icon name="x" />
      </button>
      {error && <span role="alert">{error}</span>}
    </span>
  )
}

function siteOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url // not an address yet: SafeLink shows it as text
  }
}
