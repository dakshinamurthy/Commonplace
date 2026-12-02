import { type ChangeEvent, useEffect, useState } from 'react'
import { addImage, failInterruptedFetch, failInterruptedOcr } from '../../capture'
import { logFailure } from '../logFailure'
import { notifyDraftsChanged } from './useDrafts'

// The upload box: stores the chosen file as a draft, selects it, and refreshes the lists again when
// its text has been read. A draft left `pending` by an earlier visit has no OCR job any more, so it
// is marked failed when the Inbox opens.
export function useUpload(select: (draftId: string) => void) {
  const [uploadError, setUploadError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)

  useEffect(() => {
    Promise.all([failInterruptedOcr(), failInterruptedFetch()]).then(
      ([ocr, fetched]) => ocr + fetched > 0 && notifyDraftsChanged(),
      (failure: unknown) => logFailure('Could not check unfinished drafts.', failure),
    )
  }, [])

  async function onFileChosen(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      const result = await addImage(file)
      const isFull = !result.ok && 'reason' in result
      setStorageFull(isFull)
      setUploadError(result.ok || isFull ? undefined : result.message)
      if (result.ok) {
        select(result.draftId)
        // The draft shows at once as "reading text…"; it is read again when OCR is done.
        void result.ocrDone.then(notifyDraftsChanged)
      }
      notifyDraftsChanged()
    } catch (failure) {
      logFailure('Could not store the upload.', failure)
      setUploadError('Could not store this file. Please try again.')
    }
    // Clearing the input lets the same file be chosen again.
    input.value = ''
  }

  return { uploadError, storageFull, onFileChosen }
}
