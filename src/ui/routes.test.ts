import { describe, expect, it } from 'vitest'
import { parseRoute } from './routes'

// D-19 hash routes; security: route params are validated as UUID before use.
const NOTE_ID = '123e4567-e89b-42d3-a456-426614174000'

describe('parseRoute', () => {
  it.each([
    ['#/you', { screen: 'you' }],
    ['#/discover', { screen: 'discover' }],
    // The addresses from before You still open it, so saved links keep working.
    ['#/inbox', { screen: 'you' }],
    ['#/notes', { screen: 'you' }],
    ['#/graph', { screen: 'graph' }],
    [`#/notes/${NOTE_ID}`, { screen: 'note', id: NOTE_ID }],
    [`#/notes/${NOTE_ID.toUpperCase()}`, { screen: 'note', id: NOTE_ID }],
    ['#/ask', { screen: 'ask' }],
    ['#/library', { screen: 'library' }],
    [`#/library/${NOTE_ID}`, { screen: 'learning', id: NOTE_ID }],
    // A course or deck address that is not one UUID goes back to the Library.
    ['#/library/<script>', { screen: 'library' }],
    [`#/library/${NOTE_ID}/extra`, { screen: 'library' }],
  ])('reads %s', (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected)
  })

  it.each([[''], ['#'], ['#/'], ['#/nowhere'], ['#/you/extra']])('sends %j to You', (hash) => {
    expect(parseRoute(hash)).toEqual({ screen: 'you' })
  })

  // TC-SEC-015 (M-11, F-7 routes): a note address that is not exactly one UUID is "Note not found".
  // The route carries no id, so the crafted text can neither reach the database nor be shown.
  it.each([
    ['#/notes/not-a-uuid'],
    ['#/notes/123'],
    ['#/notes/'],
    ['#/notes/%3Cscript%3Ealert(1)%3C%2Fscript%3E'],
    ['#/notes/<script>alert(1)</script>'],
    ['#/notes/../graph'],
    [`#/notes/${NOTE_ID}/extra`],
    [`#/notes/${NOTE_ID}%00`],
  ])('shows "Note not found" for %j without carrying the id', (hash) => {
    expect(parseRoute(hash)).toEqual({ screen: 'note-not-found' })
  })
})
