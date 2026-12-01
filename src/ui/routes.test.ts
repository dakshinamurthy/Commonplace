import { describe, expect, it } from 'vitest'
import { parseRoute } from './routes'

// D-19 hash routes; security: route params are validated as UUID before use.
const NOTE_ID = '123e4567-e89b-42d3-a456-426614174000'

describe('parseRoute', () => {
  it.each([
    ['#/inbox', { screen: 'inbox' }],
    ['#/notes', { screen: 'notes' }],
    ['#/graph', { screen: 'graph' }],
    [`#/notes/${NOTE_ID}`, { screen: 'note', id: NOTE_ID }],
    [`#/notes/${NOTE_ID.toUpperCase()}`, { screen: 'note', id: NOTE_ID }],
  ])('reads %s', (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected)
  })

  it.each([
    [''],
    ['#'],
    ['#/'],
    ['#/nowhere'],
    ['#/inbox/extra'],
    ['#/notes/not-a-uuid'],
    ['#/notes/../graph'],
    [`#/notes/${NOTE_ID}/extra`],
    ['#/notes/<script>alert(1)</script>'],
  ])('sends %j to the Inbox', (hash) => {
    expect(parseRoute(hash)).toEqual({ screen: 'inbox' })
  })
})
