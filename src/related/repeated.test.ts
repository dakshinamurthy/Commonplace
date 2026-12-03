import { describe, expect, it } from 'vitest'
import type { Note } from '../notes'
import { findRepeated } from './repeated'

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

// `count` distinct words that are not stop words: w1 w2 ... (from `first`).
function words(count: number, first = 1): string {
  return Array.from({ length: count }, (_, index) => `w${first + index}`).join(' ')
}

const draftOf = (text: string) => ({ title: '', text })

// TC-026 (R-009, D-6): Jaccard overlap of the word sets, flagged at 0.60 and not at 0.59.
describe('findRepeated', () => {
  it('flags a note whose word set overlaps the draft at exactly 0.60 (3 shared, 5 in all)', () => {
    const note = aNote({ text: words(4) }) // w1 w2 w3 w4
    expect(findRepeated(draftOf(`${words(3)} w9`), [note])).toBe(note) // w1 w2 w3 w9
  })

  it('does not flag a note at 0.59 (10 shared, 17 in all)', () => {
    const note = aNote({ text: words(10) })
    expect(findRepeated(draftOf(`${words(10)} ${words(7, 11)}`), [note])).toBeUndefined()
  })

  it('counts the title as part of the word set, the way related suggestions do', () => {
    const note = aNote({ title: 'w1 w2', text: words(4, 3) }) // w1 w2 w3 w4 w5 w6
    expect(findRepeated(draftOf(words(6)), [note])).toBe(note)
  })

  it('ignores stop words and single letters', () => {
    const note = aNote({ text: `the a ${words(3)} of` })
    expect(findRepeated(draftOf(`and ${words(3)} x to`), [note])).toBe(note)
  })

  it('names the closest note when several overlap', () => {
    const near = aNote({ text: words(6) })
    const far = aNote({ text: words(4) })
    expect(findRepeated(draftOf(words(6)), [far, near])).toBe(near)
  })

  it('flags nothing for a draft or note with no words', () => {
    expect(findRepeated(draftOf(''), [aNote({ text: '' })])).toBeUndefined()
    expect(findRepeated(draftOf('the and'), [aNote({ text: 'of to' })])).toBeUndefined()
  })
})
