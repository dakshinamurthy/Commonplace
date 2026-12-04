// The You list (prototype v2): drafts and notes together, newest first, with All / Unread / Drafts
// filters and an unread count (DoD-4).
import { describe, expect, test } from 'vitest'
import type { Draft, Note } from '../../notes'
import type { SearchIndex } from '../../search'
import { unreadCount, youItems, type YouQuery } from './youItems'

function aNote(id: string, capturedAt: string, read: boolean): Note {
  return { id, title: id, text: '', tags: [], urls: [], source: 'link', capturedAt, updatedAt: capturedAt, read }
}

function aDraft(id: string, capturedAt: string, read?: boolean): Draft {
  return { id, source: 'link', ocrText: '', urls: [], ocrStatus: 'done', capturedAt, read }
}

// A stand-in index: `all` in the order given, `search` finds notes whose title holds the query.
function indexOf(notes: Note[]): SearchIndex {
  return {
    all: () => notes,
    search: (query) => notes.filter((note) => note.title.includes(query)).map((note) => ({ note, terms: [query] })),
    upsert: () => undefined,
    remove: () => undefined,
  }
}

const notes = [aNote('read-note', '2026-12-03T09:00:00.000Z', true), aNote('unread-note', '2026-12-03T07:00:00.000Z', false)]
const drafts = [aDraft('new-draft', '2026-12-03T10:00:00.000Z', false), aDraft('old-draft', '2026-12-03T08:00:00.000Z')]
const query = (fields: Partial<YouQuery>): YouQuery => ({ drafts, index: indexOf(notes), query: '', filter: 'all', openId: undefined, ...fields })
const ids = (fields: Partial<YouQuery>) => youItems(query(fields)).map((item) => (item.kind === 'note' ? item.note.id : item.draft.id))

describe('youItems', () => {
  test('All lists drafts and notes together, newest first', () => {
    expect(ids({})).toEqual(['new-draft', 'read-note', 'old-draft', 'unread-note'])
  })

  test('Unread lists only unread items; a draft without the flag is a draft from before it, so read', () => {
    expect(ids({ filter: 'unread' })).toEqual(['new-draft', 'unread-note'])
  })

  test('Unread keeps the open item, so reading it does not make it vanish from under the user', () => {
    expect(ids({ filter: 'unread', openId: 'read-note' })).toEqual(['new-draft', 'read-note', 'unread-note'])
  })

  test('Drafts lists only drafts', () => {
    expect(ids({ filter: 'drafts' })).toEqual(['new-draft', 'old-draft'])
  })

  test('a search lists only the notes it found, whatever the filter', () => {
    expect(ids({ query: 'unread', filter: 'drafts' })).toEqual(['unread-note'])
  })
})

test('unreadCount counts unread drafts and notes (DoD-4)', () => {
  expect(unreadCount(drafts, notes)).toBe(2)
  expect(unreadCount([], [])).toBe(0)
})
