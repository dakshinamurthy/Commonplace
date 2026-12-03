import { useEffect, useRef, useState } from 'react'
import { type Draft, setDraftRead } from '../../notes'
import { clearDraftSelection, notifyDraftsChanged, onSelectDraft, peekDraftSelection } from '../inbox/useDrafts'
import { logFailure } from '../logFailure'

// Which draft is open beside the list. + New opens its new draft here, from any screen; opening a
// note (the address changes) closes the draft.
export function useOpenDraft(selectedNoteId: string | undefined): [string | undefined, (id: string | undefined) => void] {
  const [openId, setOpenId] = useState<string | undefined>(peekDraftSelection)
  useEffect(() => {
    clearDraftSelection()
    return onSelectDraft(setOpenId)
  }, [])
  useEffect(() => {
    if (selectedNoteId !== undefined) setOpenId(undefined)
  }, [selectedNoteId])
  return [openId, setOpenId]
}

// Opening a draft marks it read (DoD-2), once per opening: marking it unread while it is open
// keeps it unread (DoD-3). The draft may still be loading when it opens, so this waits for it.
export function useMarkDraftRead(openId: string | undefined, drafts: Draft[] | undefined): void {
  const marked = useRef<string | undefined>(undefined)
  const draft = openId === undefined ? undefined : drafts?.find((candidate) => candidate.id === openId)
  useEffect(() => {
    if (openId === undefined) marked.current = undefined
    if (!draft || marked.current === draft.id) return
    marked.current = draft.id
    if (draft.read !== false) return
    setDraftRead(draft.id, true).then(notifyDraftsChanged, (failure: unknown) => logFailure('Could not mark the draft read.', failure))
  }, [openId, draft])
}

// Escape closes the open draft, unless a dialog is open: then Escape is the dialog's.
export function useCloseOnEscape(active: boolean, close: () => void): void {
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, close])
}
