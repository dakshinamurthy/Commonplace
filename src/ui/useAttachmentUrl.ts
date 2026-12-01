import { useEffect, useState } from 'react'
import { getAttachment } from '../notes'
import { logFailure } from './logFailure'

// A temporary `blob:` address for a stored image, released when the image is no longer shown.
// The CSP allows `blob:` for images (img-src), so the image never needs a network address.
export function useAttachmentUrl(attachmentId: string): string | undefined {
  const [url, setUrl] = useState<string>()

  useEffect(() => {
    let objectUrl: string | undefined
    let cancelled = false
    getAttachment(attachmentId).then(
      (attachment) => {
        if (cancelled || !attachment) return
        objectUrl = URL.createObjectURL(attachment.data)
        setUrl(objectUrl)
      },
      (error: unknown) => logFailure('Could not read the stored image.', error),
    )
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachmentId])

  return url
}
