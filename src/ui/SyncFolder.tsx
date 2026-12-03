import { useState } from 'react'
import { askAccess, checkAccess, chooseFolder, type Folder, type SyncResult, syncFolder } from '../folder'
import { Icon } from './Icon'
import { logFailure } from './logFailure'
import { reindexNote } from './notes/noteSearch'

type Outcome = { kind: 'status' | 'alert'; text: string }

// Sync (folder watch): on every screen, beside + and Settings. Each click makes sure the app may
// read a folder (DoD-1), asking the user when it may not (DoD-2), then reads only the files it has
// never read (DoD-3, DoD-4). What happened is said beside the button.
export function SyncFolder() {
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>()

  async function sync(): Promise<void> {
    setBusy(true)
    setOutcome(undefined)
    try {
      setOutcome(await syncOnce())
    } catch (failure) {
      logFailure('Could not sync the folder.', failure)
      setOutcome({ kind: 'alert', text: 'Could not sync the folder.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sync-folder">
      {outcome && <p role={outcome.kind} className="sync-outcome">{outcome.text}</p>}
      <button type="button" className="icon-button" aria-label="Sync folder" title="Sync folder" disabled={busy} onClick={() => void sync()}>
        <Icon name="refresh" />
      </button>
    </div>
  )
}

async function syncOnce(): Promise<Outcome> {
  const folder = await readableFolder()
  if (typeof folder === 'string') return { kind: 'alert', text: folder }
  const result = await syncFolder(folder)
  await Promise.all(result.added.map((id) => reindexNote(id)))
  return { kind: result.skipped.length > 0 ? 'alert' : 'status', text: summaryOf(result) }
}

// The folder the app may read now, or why there is none.
async function readableFolder(): Promise<Folder | string> {
  const access = await checkAccess()
  if (access.state === 'unsupported') return 'This browser cannot open folders. Use Chrome or Edge.'
  if (access.state === 'granted') return access.folder
  if (access.state === 'ask') return (await askAccess(access.folder)) ? access.folder : 'Commonplace needs your permission to read the folder.'
  return (await chooseFolder()) ?? 'No folder chosen.'
}

function summaryOf({ folder, added, skipped }: SyncResult): string {
  const read = added.length === 0 ? `Nothing new in ${folder}.` : `Added ${added.length} new ${added.length === 1 ? 'note' : 'notes'} from ${folder}.`
  const refused = skipped.map((file) => `${file.name}: ${file.reason}`).join(' ')
  return refused ? `${read} Not read: ${refused}` : read
}
