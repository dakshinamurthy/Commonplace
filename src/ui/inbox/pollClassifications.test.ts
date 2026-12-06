// TC-007 (R-008, D-35): the Inbox polls classifications every 2 s only while a draft is busy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Draft } from '../../notes'
import { pollClassifications } from './pollClassifications'

const draft = (id: string, classification?: Draft['classification']): Draft => ({ id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '', classification })

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('pollClassifications', () => {
  it('does not poll when no draft is waiting or classifying', () => {
    const read = vi.fn()
    pollClassifications([draft('a', 'content'), draft('b')], { read, onSettled: vi.fn(), everyMs: 2000 })
    vi.advanceTimersByTime(10_000)
    expect(read).not.toHaveBeenCalled()
  })

  it('reads only the busy drafts every 2 s, and reloads once one settles', async () => {
    const read = vi.fn().mockResolvedValueOnce({ a: 'waiting', b: 'classifying' }).mockResolvedValueOnce({ a: 'classifying', b: 'content' })
    const onSettled = vi.fn()
    pollClassifications([draft('a', 'waiting'), draft('b', 'classifying'), draft('c', 'content')], { read, onSettled, everyMs: 2000 })
    await vi.advanceTimersByTimeAsync(1999)
    expect(read).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toHaveBeenLastCalledWith(['a', 'b'])
    expect(onSettled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(onSettled).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('stops when told to, as on unmount', async () => {
    const read = vi.fn().mockResolvedValue({ a: 'waiting' })
    const stop = pollClassifications([draft('a', 'waiting')], { read, onSettled: vi.fn(), everyMs: 2000 })
    stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(read).not.toHaveBeenCalled()
  })
})
