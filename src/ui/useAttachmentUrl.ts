import { useEffect, useState } from 'react'
import { getAttachment } from '../notes'
import { createBlobUrl, revokeBlobUrl } from './blobUrls'
import { logFailure } from './logFailure'

// A temporary `blob:` address for a stored image, released when the image is no longer shown.
// The CSP allows `blob:` for images (img-src), so the image never needs a network address. A link
// draft or note has no image, so there is nothing to read.
export function useAttachmentUrl(attachmentId: string | undefined): string | undefined {
  const [url, setUrl] = useState<string>()

  useEffect(() => {
    let objectUrl: string | undefined
    let cancelled = false
    if (attachmentId === undefined) return
    getAttachment(attachmentId).then(
      (attachment) => {
        if (cancelled || !attachment) return
        objectUrl = createBlobUrl(attachment.data)
        setUrl(objectUrl)
      },
      (error: unknown) => logFailure('Could not read the stored image.', error),
    )
    return () => {
      cancelled = true
      if (objectUrl) revokeBlobUrl(objectUrl)
    }
  }, [attachmentId])

  return url
}
