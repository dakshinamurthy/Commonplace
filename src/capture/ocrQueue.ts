import type { OcrWorker } from '../ocr'
import { logFailure } from './logFailure'

export type OcrOutcome = { status: 'done'; text: string } | { status: 'failed' } | { status: 'cancelled' }

// A queued image. `isStale` says the result must not be written: the job was cancelled, or the
// generation moved on (Delete all) after it was queued (M-10).
export type OcrJob = { result: Promise<OcrOutcome>; isStale: () => boolean }

export type OcrQueueOptions = {
  createWorker: () => Promise<OcrWorker>
  timeoutMs?: number
  maxPending?: number
}

const DEFAULT_TIMEOUT_MS = 60_000 // M-5
const DEFAULT_MAX_PENDING = 20 // M-5

type Entry = {
  key: string
  image: Blob
  generation: number
  cancelled: boolean
  settle: (outcome: OcrOutcome) => void
  // Set while the entry runs: ends the wait for the worker.
  abort?: (reason: Error) => void
}

// The OCR work line: one image at a time, at most `maxPending` waiting or running (M-5). A job that
// takes longer than the timeout fails and its worker is thrown away; the next job starts a new one.
export class OcrQueue {
  readonly #options: Required<OcrQueueOptions>
  readonly #waiting: Entry[] = []
  #running: Entry | undefined
  #worker: Promise<OcrWorker> | undefined
  #generation = 0

  constructor(options: OcrQueueOptions) {
    this.#options = { timeoutMs: DEFAULT_TIMEOUT_MS, maxPending: DEFAULT_MAX_PENDING, ...options }
  }

  get pending(): number {
    return this.#waiting.length + (this.#running ? 1 : 0)
  }

  hasRoom(): boolean {
    return this.pending < this.#options.maxPending
  }

  has(key: string): boolean {
    return this.#running?.key === key || this.#waiting.some((entry) => entry.key === key)
  }

  // Adds an image to the line, or returns undefined when `maxPending` are already pending.
  enqueue(key: string, image: Blob): OcrJob | undefined {
    if (!this.hasRoom()) return undefined
    let settle: (outcome: OcrOutcome) => void = () => undefined
    const result = new Promise<OcrOutcome>((resolve) => (settle = resolve))
    const entry: Entry = { key, image, generation: this.#generation, cancelled: false, settle }
    this.#waiting.push(entry)
    void this.#pump()
    return { result, isStale: () => entry.cancelled || entry.generation !== this.#generation }
  }

  // Discard: a waiting job is dropped; a running one is stopped and its worker thrown away.
  cancel(key: string): void {
    const entry = this.#waiting.find((candidate) => candidate.key === key) ?? (this.#running?.key === key ? this.#running : undefined)
    if (entry) this.#cancelEntry(entry)
  }

  // Delete all: every job is cancelled and every job queued before now becomes stale.
  cancelAll(): void {
    this.#generation++
    for (const entry of [...this.#waiting, ...(this.#running ? [this.#running] : [])]) this.#cancelEntry(entry)
  }

  #cancelEntry(entry: Entry): void {
    entry.cancelled = true
    const index = this.#waiting.indexOf(entry)
    if (index >= 0) {
      this.#waiting.splice(index, 1)
      entry.settle({ status: 'cancelled' })
    } else {
      entry.abort?.(new Error('cancelled'))
    }
  }

  async #pump(): Promise<void> {
    const next = this.#running ? undefined : this.#waiting.shift()
    if (!next) return
    this.#running = next
    next.settle(await this.#run(next))
    this.#running = undefined
    void this.#pump()
  }

  async #run(entry: Entry): Promise<OcrOutcome> {
    try {
      return { status: 'done', text: await this.#recognizeWithin(entry) }
    } catch (failure) {
      this.#dropWorker()
      if (entry.cancelled) return { status: 'cancelled' }
      logFailure('OCR failed.', failure)
      return { status: 'failed' }
    }
  }

  // Races the worker against the timeout and against a cancel; whichever comes first ends the wait.
  async #recognizeWithin(entry: Entry): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const interrupted = new Promise<never>((_, reject) => {
      entry.abort = reject
      timer = setTimeout(() => reject(Object.assign(new Error('OCR timed out'), { name: 'TimeoutError' })), this.#options.timeoutMs)
    })
    const work = this.#startWorker().then((worker) => worker.recognize(entry.image))
    work.catch(() => undefined) // when the race is lost this must not become an unhandled rejection
    try {
      return (await Promise.race([work, interrupted])).trim()
    } finally {
      clearTimeout(timer)
    }
  }

  #startWorker(): Promise<OcrWorker> {
    this.#worker ??= this.#options.createWorker()
    return this.#worker
  }

  // After a failure the worker's state is unknown, so it is ended and the next job starts a new one.
  #dropWorker(): void {
    const dropped = this.#worker
    this.#worker = undefined
    dropped?.then((worker) => worker.terminate()).catch(() => undefined)
  }
}
