import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OcrWorker } from '../ocr'
import { OcrQueue } from './ocrQueue'

const IMAGE = new Blob(['png'], { type: 'image/png' })

// A mock worker: `recognize` answers from `script`, or never answers when it is `'hang'`.
function mockWorker(script: Array<string | Error | 'hang'>): OcrWorker & { terminated: boolean } {
  const worker = {
    terminated: false,
    recognize: vi.fn(async () => {
      const next = script.shift() ?? ''
      if (next === 'hang') return new Promise<string>(() => undefined)
      if (next instanceof Error) throw next
      return next
    }),
    terminate: vi.fn(async () => {
      worker.terminated = true
    }),
  }
  return worker
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function queueOf(...workers: OcrWorker[]): { queue: OcrQueue; createWorker: ReturnType<typeof vi.fn> } {
  const spare = [...workers]
  const createWorker = vi.fn(async () => spare.shift() ?? mockWorker(['']))
  return { queue: new OcrQueue({ createWorker }), createWorker }
}

// TC-020: the three outcomes of a job (R-002, F-5).
describe('TC-020 runOcr outcomes', () => {
  it('reports empty text as done with no text', async () => {
    const { queue } = queueOf(mockWorker(['']))

    expect(await queue.enqueue('d1', IMAGE)?.result).toEqual({ status: 'done', text: '' })
  })

  it('reports recognised text as done', async () => {
    const { queue } = queueOf(mockWorker(['Agent guide']))

    expect(await queue.enqueue('d1', IMAGE)?.result).toEqual({ status: 'done', text: 'Agent guide' })
  })

  it('reports a thrown error as failed and replaces the worker', async () => {
    const broken = mockWorker([new Error('boom')])
    const { queue, createWorker } = queueOf(broken, mockWorker(['next']))

    expect(await queue.enqueue('d1', IMAGE)?.result).toEqual({ status: 'failed' })
    expect(broken.terminated).toBe(true)
    expect(await queue.enqueue('d2', IMAGE)?.result).toEqual({ status: 'done', text: 'next' })
    expect(createWorker).toHaveBeenCalledTimes(2)
  })

  it('reports a worker that cannot start as failed', async () => {
    const queue = new OcrQueue({ createWorker: async () => Promise.reject(new Error('no wasm')) })

    expect(await queue.enqueue('d1', IMAGE)?.result).toEqual({ status: 'failed' })
  })

  it('marks a job that hangs failed after 60 s, ends that worker and uses a new one for the next job (M-5)', async () => {
    const hanging = mockWorker(['hang'])
    const { queue, createWorker } = queueOf(hanging, mockWorker(['after']))
    const first = queue.enqueue('d1', IMAGE)
    const second = queue.enqueue('d2', IMAGE)

    await vi.advanceTimersByTimeAsync(59_999)
    expect(hanging.terminated).toBe(false)
    await vi.advanceTimersByTimeAsync(1)

    expect(await first?.result).toEqual({ status: 'failed' })
    expect(hanging.terminated).toBe(true)
    expect(await second?.result).toEqual({ status: 'done', text: 'after' })
    expect(createWorker).toHaveBeenCalledTimes(2)
  })
})

// TC-SEC-005, the OCR half: one job at a time, at most 20 pending (F-5, M-5).
describe('TC-SEC-005 queue limits', () => {
  it('runs one job at a time, in the order they arrived', async () => {
    const worker = mockWorker(['first', 'second'])
    const order: string[] = []
    worker.recognize = vi.fn(async (image: Blob) => {
      order.push(`start ${await image.text()}`)
      await new Promise((resolve) => setTimeout(resolve, 10))
      order.push(`end ${await image.text()}`)
      return 'x'
    })
    const { queue } = queueOf(worker)

    const jobs = [queue.enqueue('a', new Blob(['A'])), queue.enqueue('b', new Blob(['B']))]
    await vi.advanceTimersByTimeAsync(100)
    await Promise.all(jobs.map((job) => job?.result))

    expect(order).toEqual(['start A', 'end A', 'start B', 'end B'])
  })

  it('takes 20 pending jobs and refuses the 21st until one finishes', async () => {
    const { queue } = queueOf(mockWorker(Array(20).fill('hang')))
    const jobs = Array.from({ length: 20 }, (_, i) => queue.enqueue(`d${i}`, IMAGE))

    expect(jobs.every(Boolean)).toBe(true)
    expect(queue.hasRoom()).toBe(false)
    expect(queue.enqueue('d20', IMAGE)).toBeUndefined()

    await vi.advanceTimersByTimeAsync(60_000)
    await jobs[0]?.result
    expect(queue.hasRoom()).toBe(true)
  })
})

describe('cancelling (M-10)', () => {
  it('drops a job that has not started, without running it', async () => {
    const worker = mockWorker(['hang', 'never asked'])
    const { queue } = queueOf(worker)
    queue.enqueue('d1', IMAGE)
    const waiting = queue.enqueue('d2', IMAGE)

    queue.cancel('d2')

    expect(await waiting?.result).toEqual({ status: 'cancelled' })
    expect(waiting?.isStale()).toBe(true)
    expect(worker.recognize).toHaveBeenCalledTimes(1)
  })

  it('stops the running job, ends its worker and goes on to the next', async () => {
    const hanging = mockWorker(['hang'])
    const { queue } = queueOf(hanging, mockWorker(['next']))
    const running = queue.enqueue('d1', IMAGE)
    const next = queue.enqueue('d2', IMAGE)
    await vi.advanceTimersByTimeAsync(0)

    queue.cancel('d1')

    expect(await running?.result).toEqual({ status: 'cancelled' })
    expect(hanging.terminated).toBe(true)
    expect(await next?.result).toEqual({ status: 'done', text: 'next' })
  })

  it('cancelAll cancels every job and makes jobs from before it stale', async () => {
    const { queue } = queueOf(mockWorker(['hang']), mockWorker(['fresh']))
    const before = queue.enqueue('d1', IMAGE)
    const waiting = queue.enqueue('d2', IMAGE)
    await vi.advanceTimersByTimeAsync(0)

    queue.cancelAll()
    const after = queue.enqueue('d3', IMAGE)

    expect(await before?.result).toEqual({ status: 'cancelled' })
    expect(await waiting?.result).toEqual({ status: 'cancelled' })
    expect(before?.isStale()).toBe(true)
    expect(await after?.result).toEqual({ status: 'done', text: 'fresh' })
    expect(after?.isStale()).toBe(false)
  })
})

// TC-SEC-014: a failure logs the error's name and a fixed sentence, never its message (F-14, M-14).
describe('TC-SEC-014 logging', () => {
  it('logs only the error name and a static message', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const secret = new TypeError('failed on https://secret.example/note-text.png')
    const { queue } = queueOf(mockWorker([secret]))

    await queue.enqueue('d1', IMAGE)?.result

    expect(error.mock.calls).toEqual([['OCR failed.', 'TypeError']])
  })

  it('logs the same two things for a timeout', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { queue } = queueOf(mockWorker(['hang']))
    const job = queue.enqueue('d1', IMAGE)

    await vi.advanceTimersByTimeAsync(60_000)
    await job?.result

    expect(error.mock.calls).toEqual([['OCR failed.', 'TimeoutError']])
  })
})
