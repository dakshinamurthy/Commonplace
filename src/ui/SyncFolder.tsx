import { useEffect, useState } from 'react'
import { askAccess, checkAccess, type ChosenFolder, chooseFolder, type SyncResult, syncFolder } from '../folder'
import { Icon } from './Icon'
import { logFailure } from './logFailure'
import { notifyDraftsChanged } from './inbox/useDrafts'
import { reindexNote } from './notes/noteSearch'

// What the last Sync said, and whether to offer choosing another folder.
type Outcome = { kind: 'status' | 'alert'; text: string; offerChoose?: boolean }

const NEEDS_PERMISSION = 'Commonplace needs your permission to read the folder.'
const UNSUPPORTED: Outcome = { kind: 'alert', text: 'This browser cannot open folders. Use Chrome or Edge.' }

// + → Folder lives in NewMenu, but what it says belongs beside Sync, so the menu sends this event.
const ADD_FOLDER = 'commonplace:add-folder'

// Called from the menu item's click, so the folder picker still counts as opened by the user.
export function requestAddFolder(): void {
  window.dispatchEvent(new Event(ADD_FOLDER))
}

// Sync (folder watch): on every screen, beside + and Settings. A folder is added with + → Folder;
// until one is, Sync is disabled. Each click makes sure the app may
// read a folder (DoD-1), asking the user when it may not (DoD-2), then reads only the files it has
// never read (DoD-3, DoD-4). When access is refused, Choose another folder opens the picker.
// Both message areas stay on the page, so a screen reader announces each new message.
export function SyncFolder() {
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>()
  const [hasFolder, refreshHasFolder] = useHasFolder()
  useOnAddFolder(() => void run(addedFolder, 'Choosing a folder…'))

  async function run(find: () => Promise<ChosenFolder | Outcome>, pending = 'Syncing…'): Promise<void> {
    if (busy) return
    setBusy(true)
    setOutcome({ kind: 'status', text: pending })
    try {
      const found = await find()
      setOutcome('folder' in found ? await syncAndSay(found) : found)
    } catch (failure) {
      logFailure('Could not sync the folder.', failure)
      setOutcome({ kind: 'alert', text: 'Could not sync the folder.', offerChoose: true })
    } finally {
      setBusy(false)
      await refreshHasFolder()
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
      <button type="button" className="icon-button" aria-label="Sync folder" title={hasFolder ? 'Sync folder' : 'Add a folder with + → Folder first'} disabled={!hasFolder} aria-busy={busy ? 'true' : 'false'} onClick={() => void run(readableFolder)}>
        <Icon name="refresh" />
      </button>
    </div>
  )
}

function useOnAddFolder(onAdd: () => void): void {
  useEffect(() => {
    window.addEventListener(ADD_FOLDER, onAdd)
    return () => window.removeEventListener(ADD_FOLDER, onAdd)
  })
}

// Whether a folder has been added, so Sync can be off until one is.
function useHasFolder(): [boolean, () => Promise<void>] {
  const [hasFolder, setHasFolder] = useState(false)
  async function refresh(): Promise<void> {
    try {
      const access = await checkAccess()
      setHasFolder(access.state === 'ask' || access.state === 'granted')
    } catch (failure) {
      logFailure('Could not check the folder.', failure)
    }
  }
  useEffect(() => void refresh(), [])
  return [hasFolder, refresh]
}

async function syncAndSay(chosen: ChosenFolder): Promise<Outcome> {
  const result = await syncFolder(chosen)
  await Promise.all(result.added.map((id) => reindexNote(id)))
  if (result.drafts.length > 0) notifyDraftsChanged()
  for (const done of result.readings) void done.then(notifyDraftsChanged)
  return { kind: result.skipped.length > 0 ? 'alert' : 'status', text: summaryOf(result) }
}

// The folder the app may read now, or why there is none.
async function readableFolder(): Promise<ChosenFolder | Outcome> {
  const access = await checkAccess()
  if (access.state === 'unsupported') return UNSUPPORTED
  if (access.state === 'granted') return access.chosen
  if (access.state === 'ask') return (await askAccess(access.chosen.folder)) ? access.chosen : { kind: 'alert', text: NEEDS_PERMISSION, offerChoose: true }
  return { kind: 'alert', text: 'No folder yet. Add one with + → Folder.' }
}

// + → Folder: the user picks the folder to watch; nothing is read until they click Sync.
async function addedFolder(): Promise<Outcome> {
  if ((await checkAccess()).state === 'unsupported') return UNSUPPORTED
  const chosen = await chooseFolder()
  return chosen ? { kind: 'status', text: `Watching ${chosen.folder.name}. Click Sync to read it.` } : { kind: 'status', text: 'No folder chosen.' }
}

async function pickedFolder(): Promise<ChosenFolder | Outcome> {
  return (await chooseFolder()) ?? { kind: 'status', text: 'No folder chosen.' }
}

function summaryOf({ folder, added, drafts, skipped }: SyncResult): string {
  const count = added.length + drafts.length
  const read = count === 0 ? `Nothing new in ${folder}.` : `Added ${count} new ${count === 1 ? 'item' : 'items'} from ${folder}.`
  const refused = skipped.map((file) => `${file.name}: ${file.reason}`).join(' ')
  return refused ? `${read} Not read: ${refused}` : read
}
