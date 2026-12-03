import { useState } from 'react'
import { askAccess, checkAccess, type ChosenFolder, chooseFolder, type SyncResult, syncFolder } from '../folder'
import { Icon } from './Icon'
import { logFailure } from './logFailure'
import { reindexNote } from './notes/noteSearch'

// What the last Sync said, and whether to offer choosing another folder.
type Outcome = { kind: 'status' | 'alert'; text: string; offerChoose?: boolean }

const NEEDS_PERMISSION = 'Commonplace needs your permission to read the folder.'

// Sync (folder watch): on every screen, beside + and Settings. Each click makes sure the app may
// read a folder (DoD-1), asking the user when it may not (DoD-2), then reads only the files it has
// never read (DoD-3, DoD-4). When access is refused, Choose another folder opens the picker.
// Both message areas stay on the page, so a screen reader announces each new message.
export function SyncFolder() {
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>()

  async function run(find: () => Promise<ChosenFolder | Outcome>): Promise<void> {
    if (busy) return
    setBusy(true)
    setOutcome({ kind: 'status', text: 'Syncing…' })
    try {
      const found = await find()
      setOutcome('folder' in found ? await syncAndSay(found) : found)
    } catch (failure) {
      logFailure('Could not sync the folder.', failure)
      setOutcome({ kind: 'alert', text: 'Could not sync the folder.', offerChoose: true })
    } finally {
      setBusy(false)
    }
  }

  const say = (kind: Outcome['kind']) => (outcome?.kind === kind ? outcome.text : '')
  return (
    <div className="sync-folder">
      <p role="status" className="sync-outcome">{say('status')}</p>
      <p role="alert" className="sync-outcome">{say('alert')}</p>
      {outcome?.offerChoose && (
        <button type="button" onClick={() => void run(pickedFolder)}>
          Choose another folder
        </button>
      )}
      <button type="button" className="icon-button" aria-label="Sync folder" title="Sync folder" aria-busy={busy ? 'true' : 'false'} onClick={() => void run(readableFolder)}>
        <Icon name="refresh" />
      </button>
    </div>
  )
}

async function syncAndSay(chosen: ChosenFolder): Promise<Outcome> {
  const result = await syncFolder(chosen)
  await Promise.all(result.added.map((id) => reindexNote(id)))
  return { kind: result.skipped.length > 0 ? 'alert' : 'status', text: summaryOf(result) }
}

// The folder the app may read now, or why there is none.
async function readableFolder(): Promise<ChosenFolder | Outcome> {
  const access = await checkAccess()
  if (access.state === 'unsupported') return { kind: 'alert', text: 'This browser cannot open folders. Use Chrome or Edge.' }
  if (access.state === 'granted') return access.chosen
  if (access.state === 'ask') return (await askAccess(access.chosen.folder)) ? access.chosen : { kind: 'alert', text: NEEDS_PERMISSION, offerChoose: true }
  return pickedFolder()
}

async function pickedFolder(): Promise<ChosenFolder | Outcome> {
  return (await chooseFolder()) ?? { kind: 'status', text: 'No folder chosen.' }
}

function summaryOf({ folder, added, skipped }: SyncResult): string {
  const read = added.length === 0 ? `Nothing new in ${folder}.` : `Added ${added.length} new ${added.length === 1 ? 'note' : 'notes'} from ${folder}.`
  const refused = skipped.map((file) => `${file.name}: ${file.reason}`).join(' ')
  return refused ? `${read} Not read: ${refused}` : read
}
