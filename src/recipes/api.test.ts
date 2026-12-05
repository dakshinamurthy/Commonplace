import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRun, startRun } from './api'

const answering = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

afterEach(() => vi.unstubAllGlobals())

// Review R-9: the helper refuses a second run of a recipe; the card says so in words.
describe('startRun', () => {
  it('says the recipe is already running when the helper answers 409', async () => {
    vi.stubGlobal('fetch', answering(409, { error: 'running' }))
    await expect(startRun('r')).rejects.toThrow('This recipe is already running.')
  })
})

// Review D-4: a run the helper no longer has says so, so the card stops polling it.
describe('getRun', () => {
  it('says the run is gone when the helper answers its own 404', async () => {
    vi.stubGlobal('fetch', answering(404, { error: 'not found' }))
    await expect(getRun('r')).rejects.toThrow('This run is gone.')
  })
})
