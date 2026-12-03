import { describe, expect, it } from 'vitest'
import type { Note } from '../notes'
import { relatedFor } from '.'

let counter = 0

function aNote(fields: Partial<Note>): Note {
  counter += 1
  return {
    id: `n${counter}`,
    title: '',
    text: '',
    tags: [],
    urls: [],
    read: true,
    attachmentId: 'a',
    capturedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...fields,
  }
}

// TC-024 (R-007, D-6): the suggestion thresholds and the reasons shown with them.
describe('relatedFor', () => {
  it('suggests a note that shares a tag, with the tag as the reason', () => {
    const note = aNote({ title: 'Note A', tags: ['ai-coding'] })
    const other = aNote({ title: 'Note B', tags: ['ai-coding', 'demo'] })

    expect(relatedFor(note, [note, other])).toEqual([{ note: other, reason: 'Shared tag: ai-coding' }])
  })

  it('suggests a note that shares 3 non-stop words, listing them in order', () => {
    const note = aNote({ text: 'Zebra planning agents' })
    const other = aNote({ text: 'agents and planning with a zebra' })

    expect(relatedFor(note, [note, other])).toEqual([{ note: other, reason: 'Shared words: agents, planning, zebra' }])
  })

  it('does not suggest a note that shares only 2 words and no tag', () => {
    const note = aNote({ text: 'agents planning budget' })
    const other = aNote({ text: 'agents planning cooking' })

    expect(relatedFor(note, [note, other])).toEqual([])
  })

  it('does not count stop words, case or punctuation differences as shared words', () => {
    const note = aNote({ text: 'The agents, and the planning! With that this' })
    const other = aNote({ text: 'THE AGENTS and the Planning with that this' })

    expect(relatedFor(note, [note, other])).toEqual([])
  })

  it('counts the title as part of a note\'s words', () => {
    const note = aNote({ title: 'Agents', text: 'planning zebra' })
    const other = aNote({ title: 'Zebra', text: 'agents planning' })

    expect(relatedFor(note, [note, other])[0]?.reason).toBe('Shared words: agents, planning, zebra')
  })

  it('names the tag when a pair shares both a tag and enough words', () => {
    const note = aNote({ text: 'agents planning zebra', tags: ['demo'] })
    const other = aNote({ text: 'agents planning zebra', tags: ['demo'] })

    expect(relatedFor(note, [note, other])[0]?.reason).toBe('Shared tag: demo')
  })

  it('never suggests the note itself', () => {
    const note = aNote({ tags: ['demo'], text: 'agents planning zebra' })

    expect(relatedFor(note, [note])).toEqual([])
  })

  it('leaves out notes the given note is already linked with, in either direction', () => {
    const note = aNote({ tags: ['demo'] })
    const linkedTo = aNote({ tags: ['demo'] })
    const linkedFrom = aNote({ tags: ['demo'] })
    const free = aNote({ tags: ['demo'] })

    const suggestions = relatedFor(note, [note, linkedTo, linkedFrom, free], new Set([linkedTo.id, linkedFrom.id]))

    expect(suggestions.map((suggestion) => suggestion.note)).toEqual([free])
  })

  it('puts tag matches before word matches, then the newer note first', () => {
    const note = aNote({ tags: ['demo'], text: 'agents planning zebra' })
    const words = aNote({ text: 'agents planning zebra', capturedAt: '2026-12-01T12:00:00.000Z' })
    const olderTag = aNote({ tags: ['demo'], capturedAt: '2026-12-01T08:00:00.000Z' })
    const newerTag = aNote({ tags: ['demo'], capturedAt: '2026-12-01T09:00:00.000Z' })

    const suggestions = relatedFor(note, [note, words, olderTag, newerTag])

    expect(suggestions.map((suggestion) => suggestion.note)).toEqual([newerTag, olderTag, words])
  })

  it('suggests at most 5 notes', () => {
    const note = aNote({ tags: ['demo'] })
    const others = Array.from({ length: 8 }, () => aNote({ tags: ['demo'] }))

    expect(relatedFor(note, [note, ...others])).toHaveLength(5)
  })
})
