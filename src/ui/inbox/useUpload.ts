import { useEffect } from 'react'
import { addImage, failInterruptedFetch, failInterruptedOcr, type ReadingOutcome } from '../../capture'
import { isPdf, uploadPdf } from '../../pdf'
import { logFailure } from '../logFailure'
import { reindexNote } from '../notes/noteSearch'
import { notifyDraftsChanged, selectDraft } from './useDrafts'

// An image answers with how its reading and classifying ended; a PDF with the note it became.
export type UploadOutcome = { ok: true; reading?: ReadingOutcome; pdfNoteId?: string } | { ok: false; storageFull: boolean; message: string }

const FAILED = 'Could not store this file. Please try again.'

// A file that calls itself a PDF goes the PDF way, where its bytes are checked and it is refused as
// "This file is not a PDF." (TC-007), not as an unsupported image.
function saysPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

// + New › Upload: an image is stored as a draft, says when its text is read (`onRead`, with the
// draft id so the dialog can cancel it), and waits for Claude's answer (D-4). A draft is opened in
// the Inbox; an ignored image left nothing behind. A PDF becomes a note at once, converting
// (pdf-ingest spike). A refusal (wrong type, too big, busy, storage full) is returned for the dialog.
export async function storeUpload(file: File, onStored: (draftId: string) => void, onRead: () => void): Promise<UploadOutcome> {
  try {
    if (saysPdf(file) || (await isPdf(file))) return await storePdf(file)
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

async function storePdf(file: File): Promise<UploadOutcome> {
  const sent = await uploadPdf(file)
  if (!sent.ok) return { ok: false, storageFull: false, message: sent.message }
  if (sent.noteId) await reindexNote(sent.noteId)
  return { ok: true, pdfNoteId: sent.noteId }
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
