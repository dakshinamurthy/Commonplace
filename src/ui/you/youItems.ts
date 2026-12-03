import type { Draft, Note } from '../../notes'
import type { SearchIndex } from '../../search'

export type Filter = 'all' | 'unread' | 'drafts'
export type YouItem = { kind: 'note'; note: Note; terms: string[] } | { kind: 'draft'; draft: Draft }

const capturedAt = (item: YouItem): string => (item.kind === 'note' ? item.note.capturedAt : item.draft.capturedAt)
export const isUnread = (item: YouItem): boolean => (item.kind === 'note' ? !item.note.read : item.draft.read === false)
const idOf = (item: YouItem): string => (item.kind === 'note' ? item.note.id : item.draft.id)

// You (prototype v2): drafts and notes in one list, newest first, like an email inbox. A search
// lists only the notes it found, best first. Unread keeps the open item, so marking it unread or
// reading it does not make it vanish from under the user.
export type YouQuery = { drafts: Draft[]; index: SearchIndex; query: string; filter: Filter; openId: string | undefined }

export function youItems({ drafts, index, query, filter, openId }: YouQuery): YouItem[] {
  if (query.trim() !== '') return index.search(query).map(({ note, terms }) => ({ kind: 'note', note, terms }))
  const notes: YouItem[] = index.all().map((note) => ({ kind: 'note', note, terms: [] }))
  const all = [...drafts.map((draft): YouItem => ({ kind: 'draft', draft })), ...notes].sort((a, b) => capturedAt(b).localeCompare(capturedAt(a)))
  if (filter === 'drafts') return all.filter((item) => item.kind === 'draft')
  if (filter === 'unread') return all.filter((item) => isUnread(item) || idOf(item) === openId)
  return all
}

export function unreadCount(drafts: Draft[], notes: Note[]): number {
  return drafts.filter((draft) => draft.read === false).length + notes.filter((note) => !note.read).length
}
