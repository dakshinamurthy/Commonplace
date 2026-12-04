import { type Draft, sourceOf } from '../../notes'

// What a draft row calls the draft: its title, else what is happening to it.
export function titleOf(draft: Draft): string {
  if (draft.title) return draft.title
  if (draft.fetchStatus === 'pending') return 'Getting title…'
  if (draft.fetchStatus === 'failed') return 'No title yet: type one'
  if (draft.ocrStatus === 'pending') return 'Reading text…'
  return sourceOf(draft) === 'link' ? siteOf(draft) : 'Untitled screenshot'
}

export function siteOf(draft: Draft): string {
  const url = draft.urls[0]
  if (sourceOf(draft) !== 'link' || !url) return draft.ocrStatus === 'failed' ? 'Text not read' : 'From a screenshot'
  return new URL(url).host
}

// Today's items show their time, older ones their date, the way an email inbox does.
export function whenOf(capturedAt: string): string {
  const date = new Date(capturedAt)
  const today = date.toDateString() === new Date().toDateString()
  return today ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
