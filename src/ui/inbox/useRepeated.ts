import { useEffect, useMemo, useState } from 'react'
import { listNotes, type Note } from '../../notes'
import { findRepeated } from '../../related'
import { logFailure } from '../logFailure'

// The kept note the draft being reviewed most repeats, checked again as the reviewer edits the
// title or text (R-009). The hint is a help only: if the notes cannot be read there is no hint, and
// Keep is unaffected.
export function useRepeated(title: string, text: string): Note | undefined {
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

  return useMemo(() => findRepeated({ title, text }, notes), [title, text, notes])
}
