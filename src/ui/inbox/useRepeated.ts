import { useEffect, useMemo, useState } from 'react'
import { listNotes, type Note } from '../../notes'
import { findDuplicateLink, findRepeated } from '../../related'
import { logFailure } from '../logFailure'

// The kept note the draft being reviewed most repeats, checked again as the reviewer edits the
// title, text or links (R-009). A note with the same link wins over one with similar words (D-7). The hint is a help only: if the notes cannot be read there is no hint, and
// Keep is unaffected.
export function useRepeated(title: string, text: string, urls: string[]): Note | undefined {
  const [notes, setNotes] = useState<Note[]>([])

  useEffect(() => {
    let cancelled = false
    listNotes().then(
      (found) => !cancelled && setNotes(found),
      (error: unknown) => logFailure('Could not read the notes for the repeated-idea hint.', error),
    )
    return () => {
      cancelled = true
    }
  }, [])

  const links = urls.join('\n')
  return useMemo(() => findDuplicateLink(links.split('\n'), notes) ?? findRepeated({ title, text }, notes), [title, text, links, notes])
}
