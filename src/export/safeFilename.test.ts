import { describe, expect, it } from 'vitest'
import { assignFilenames, safeFilename } from './safeFilename'

const SAFE_NAME = /^[^/\\]+$/

// TC-SEC-004 (F-4, M-4, CWE-22): a title can never become a path that leaves the zip or breaks an OS.
describe('safeFilename', () => {
  it.each([
    ['../x', 'x'],
    ['a/b', 'ab'],
    ['a\\b', 'ab'],
    ['What: a "plan"? <draft> | #1 ^2 [x] *', 'what-a-plan-draft-1-2-x'],
    ['  .. hidden. ', 'hidden'],
    ['line\nbreak\u0000nul\u007f', 'linebreaknul'],
    ['Agent Guide', 'agent-guide'],
    ['Ünï Café', 'ünï-café'],
  ])('turns %j into %j', (title, expected) => {
    expect(safeFilename(title)).toBe(expected)
  })

  it.each(['', '   ', '...', '. . .', '///', '\u0000'])('turns %j into "untitled"', (title) => {
    expect(safeFilename(title)).toBe('untitled')
  })

  it.each(['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'lpt9', 'Con.txt', 'nul .'])('does not use the reserved name %j', (title) => {
    expect(safeFilename(title)).toBe('untitled')
  })

  it('keeps at most 100 characters, without splitting an emoji', () => {
    expect(safeFilename('a'.repeat(300))).toHaveLength(100)
    const emoji = safeFilename('😀'.repeat(150))
    expect(Array.from(emoji)).toHaveLength(100)
    expect(emoji).toBe(emoji.normalize('NFC'))
    expect(() => encodeURIComponent(emoji)).not.toThrow() // throws on a lone surrogate
  })
})

describe('assignFilenames', () => {
  it('suffixes -2, -3 on clashes that differ only by case or normalisation', () => {
    const names = assignFilenames(['Note', 'note', 'NOTE', 'Café', 'Café', 'Note 2'])

    expect(names).toEqual(['note.md', 'note-2.md', 'note-3.md', 'café.md', 'café-2.md', 'note-2-2.md'])
    for (const name of names) expect(name).toMatch(SAFE_NAME)
  })

  it('never reuses a name that was already handed out', () => {
    expect(assignFilenames(['Note', 'Note', 'Note-2'])).toEqual(['note.md', 'note-2.md', 'note-2-2.md'])
  })
})
