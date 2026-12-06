import { useEffect } from 'react'
import { addImage, failInterruptedFetch, failInterruptedOcr } from '../../capture'
import { logFailure } from '../logFailure'
import { notifyDraftsChanged, selectDraft } from './useDrafts'

export type UploadOutcome = { ok: true } | { ok: false; storageFull: boolean; message: string }

const FAILED = 'Could not store this file. Please try again.'

// + New › Upload: stores the file as a draft and opens it in the Inbox; the lists are read again when
// its text has been read. A refusal (wrong type, too big, busy, storage full) is returned for the
// dialog to show.
export async function storeUpload(file: File): Promise<UploadOutcome> {
  try {
    const result = await addImage(file)
    if (!result.ok) return { ok: false, storageFull: 'reason' in result, message: result.message }
    selectDraft(result.draftId)
    notifyDraftsChanged()
    void result.ocrDone.then(notifyDraftsChanged)
    void result.classifyQueued.then(notifyDraftsChanged)
    return { ok: true }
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
