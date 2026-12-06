import { useEffect } from 'react'
import { addImage, failInterruptedFetch, failInterruptedOcr } from '../../capture'
import { isPdf, uploadPdf } from '../../pdf'
import { logFailure } from '../logFailure'
import { reindexNote } from '../notes/noteSearch'
import { notifyDraftsChanged, selectDraft } from './useDrafts'

export type UploadOutcome = { ok: true; pdfNoteId?: string } | { ok: false; storageFull: boolean; message: string }

const FAILED = 'Could not store this file. Please try again.'

// + New › Upload: stores the file as a draft and opens it in the Inbox; the lists are read again when
// its text has been read. A refusal (wrong type, too big, busy, storage full) is returned for the
// dialog to show. A PDF becomes a note at once, converting (pdf-ingest spike).
// A file that calls itself a PDF goes the PDF way, where its bytes are checked and it is refused as
// "This file is not a PDF." (TC-007), not as an unsupported image.
function saysPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

export async function storeUpload(file: File): Promise<UploadOutcome> {
  try {
    if (saysPdf(file) || (await isPdf(file))) return await storePdf(file)
    const result = await addImage(file)
    if (!result.ok) return { ok: false, storageFull: 'reason' in result, message: result.message }
    selectDraft(result.draftId)
    notifyDraftsChanged()
    void result.ocrDone.then(notifyDraftsChanged)
    void result.suggestDone.then(notifyDraftsChanged)
    return { ok: true }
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
