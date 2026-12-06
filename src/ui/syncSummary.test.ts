// TC-021 (R-009, R-012, D-5): what Sync says. "Added N…" at once, then each ignored file by name
// and reason as its outcome settles, in an alert once anything is ignored or not read.
import { describe, expect, it } from 'vitest'
import { syncSummary } from './syncSummary'

const base = { folder: 'Shots', count: 4, ignored: [], notRead: [] }

describe('syncSummary', () => {
  it('says how many were added, in a status line, before any outcome is in', () => {
    expect(syncSummary(base)).toEqual({ kind: 'status', text: 'Added 4 new items from Shots.' })
  })

  it('says nothing new when no file was new', () => {
    expect(syncSummary({ ...base, count: 0 })).toEqual({ kind: 'status', text: 'Nothing new in Shots.' })
  })

  it('names each ignored file with its reason, in an alert', () => {
    const ignored = [
      { name: 'blank.png', reason: 'no-text' },
      { name: 'odd.png', reason: 'unsafe' },
    ] as const
    expect(syncSummary({ ...base, ignored: [...ignored] })).toEqual({
      kind: 'alert',
      text: 'Added 4 new items from Shots. Ignored: blank.png: no text found; odd.png: looks unsafe.',
    })
  })

  it('names files it could not read after the ignored ones', () => {
    const summary = syncSummary({ ...base, count: 1, ignored: [{ name: 'blank.png', reason: 'no-text' }], notRead: [{ name: 'big.png', reason: 'Too big.' }] })
    expect(summary).toEqual({ kind: 'alert', text: 'Added 1 new item from Shots. Ignored: blank.png: no text found. Not read: big.png: Too big.' })
  })
})
