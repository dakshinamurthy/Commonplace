import { useEffect } from 'react'
import { addImage, failInterruptedFetch, failInterruptedOcr, type ReadingOutcome } from '../../capture'
import { logFailure } from '../logFailure'
import { notifyDraftsChanged, selectDraft } from './useDrafts'

export type UploadOutcome = { ok: true; reading: ReadingOutcome } | { ok: false; storageFull: boolean; message: string }

const FAILED = 'Could not store this file. Please try again.'

// + New › Upload: stores the file as a draft, says when its text is read (`onRead`, with the draft
// id so the dialog can cancel it), and waits for Claude's answer (D-4). A draft is opened in the
// Inbox; an ignored image left nothing behind. A refusal (wrong type, too big, busy, storage full)
// is returned for the dialog to show.
export async function storeUpload(file: File, onStored: (draftId: string) => void, onRead: () => void): Promise<UploadOutcome> {
  try {
    const result = await addImage(file)
    if (!result.ok) return { ok: false, storageFull: 'reason' in result, message: result.message }
    onStored(result.draftId)
    notifyDraftsChanged()
    void result.ocrDone.then(onRead)
    const reading = await result.outcome
    if (reading.status === 'draft') selectDraft(result.draftId)
    notifyDraftsChanged()
    return { ok: true, reading }
  } catch (failure) {
    logFailure('Could not store the upload.', failure)
    return { ok: false, storageFull: false, message: FAILED }
  }
}

// A draft left reading text or fetching a title by an earlier visit has no job any more, so it is
// marked failed when the Inbox opens and the user can finish it by hand.
export function useRecoverDrafts(): void {
  useEffect(() => {
    Promise.all([failInterruptedOcr(), failInterruptedFetch()]).then(
      ([ocr, fetched]) => ocr + fetched > 0 && notifyDraftsChanged(),
      (failure: unknown) => logFailure('Could not check unfinished drafts.', failure),
    )
  }, [])
}
