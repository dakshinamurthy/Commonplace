import { useCallback, useEffect, useState } from 'react'
import { addLink, backlinksOf, linksFrom, type Note, removeLink } from '../../notes'
import { relatedFor, type Suggestion } from '../../related'
import { logFailure } from '../logFailure'
import { loadSearchIndex } from './noteSearch'

type Loaded = { suggestions: Suggestion[]; links: Note[]; backlinks: Note[] }

export type RelatedState =
  | { status: 'loading' }
  | { status: 'error' }
  | ({ status: 'ready' } & Loaded)

// What a note shows beside its text: the notes it suggests, the notes it links to, and the notes
// linking to it. Everything is read again after each change, so the stored links are the only truth
// (D-10). Dismissed suggestions are remembered only while this note stays open (D-6).
export function useRelated(note: Note) {
  const [version, setVersion] = useState(0)
  const [state, setState] = useReadAll(note, version)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const [storageFull, setStorageFull] = useState(false)

  // Runs a change, then reads again. A refusal other than a full browser (the other note was
  // deleted meanwhile) needs no message: the new read no longer shows it.
  const change = useCallback(async (write: () => Promise<{ ok: boolean; reason?: string } | void>) => {
    setStorageFull(false)
    try {
      const result = await write()
      if (result && !result.ok && result.reason === 'storage-full') setStorageFull(true)
    } catch (error) {
      logFailure('Could not change the link.', error)
      setState({ status: 'error' })
      return
    }
    setVersion((current) => current + 1)
  }, [])

  const add = (suggestion: Suggestion) => change(() => addLink(note.id, suggestion.note.id, suggestion.reason))
  const remove = (target: Note) => change(() => removeLink(note.id, target.id))
  const dismiss = (target: Note) => setDismissed((current) => new Set(current).add(target.id))

  const visible = state.status === 'ready' ? state.suggestions.filter((s) => !dismissed.has(s.note.id)) : []
  return { state, suggestions: visible, storageFull, add, remove, dismiss }
}

// Reads again whenever the note is saved or a link changes (`version`).
function useReadAll(note: Note, version: number) {
  const [state, setState] = useState<RelatedState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    readAll(note).then(
      (loaded) => !cancelled && setState({ status: 'ready', ...loaded }),
      (error: unknown) => {
        logFailure('Could not read related notes.', error)
        if (!cancelled) setState({ status: 'error' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [note, version])
  return [state, setState] as const
}

// Suggestions come from the search index's notes, not `listNotes()`: the list cuts PDF text short
// and the index holds it whole (design D-4), so Related still sees words anywhere in a PDF.
export async function readAll(note: Note): Promise<Loaded> {
  const [index, links, backlinks] = await Promise.all([loadSearchIndex(), linksFrom(note.id), backlinksOf(note.id)])
  const notes = index.all()
  const linkedIds = new Set([...links, ...backlinks].map((other) => other.id))
  return { suggestions: relatedFor(note, notes, linkedIds), links, backlinks }
}
