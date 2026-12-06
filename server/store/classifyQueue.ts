import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Claude } from './claude.ts'
import { type ClassifyJob, classifyNow, failWaiting } from './classify.ts'
import type { Store } from './database.ts'

// The store server's classification queue (technical-design.md D-2, D-32): one `claude` run at a
// time, first in first out, at most `maxPending` waiting. It lives in the server rather than the
// page, so a reload or a second tab neither loses nor doubles a run.
export type QueueOptions = { timeoutMs: number; maxPending: number }

// How many ignored ids are remembered for the classification read; lost on restart (D-16).
const IGNORED_KEPT = 200

// Back-pressure (D-35, security F-10): this many runs in a row without an answer pause the queue
// for PAUSE_MS, so a hung or broken `claude` is not asked again for every waiting draft.
const FAILURES_TO_PAUSE = 3
const PAUSE_MS = 60_000

export class ClassifyQueue {
  private readonly claude: Claude
  private readonly options: QueueOptions
  private readonly pending: ClassifyJob[] = []
  // The job whose run is open. A cancelled one keeps the slot until its run closes, so at most one
  // `claude` ever runs (D-32); `kill` ends its child when the server stops.
  private current: { job: ClassifyJob; kill: AbortController } | undefined
  private readonly ignored: string[] = []
  private failuresInARow = 0
  private pausedUntil = 0

  constructor(claude: Claude, options: QueueOptions) {
    this.claude = claude
    this.options = options
  }

  isFull(): boolean {
    return this.pending.length >= this.options.maxPending
  }

  isPaused(): boolean {
    return Date.now() < this.pausedUntil
  }

  enqueue(store: Store, id: string): 'queued' | 'full' | 'paused' {
    if (this.isPaused()) return 'paused'
    if (this.isFull()) return 'full'
    this.pending.push({ store, id, cancelled: false, token: crypto.randomUUID() })
    void this.next()
    return 'queued'
  }

  // Keep and Discard: the draft's job never runs, or its answer is dropped (D-12, D-26).
  cancel(id: string): void {
    const waiting = this.pending.findIndex((job) => job.id === id)
    if (waiting >= 0) this.pending.splice(waiting, 1)
    if (this.current?.job.id === id) this.current.job.cancelled = true
  }

  // Delete all: every job, waiting or running.
  cancelAll(): void {
    this.pending.length = 0
    if (this.current) this.current.job.cancelled = true
  }

  // The server is stopping: nothing more runs, and the running child is killed (D-32). Its draft
  // stays classifying until the next start makes it not classified (D-10).
  stop(): void {
    this.cancelAll()
    this.current?.kill.abort()
  }

  wasIgnored(id: string): boolean {
    return this.ignored.includes(id)
  }

  recordIgnored(id: string): void {
    this.ignored.push(id)
    if (this.ignored.length > IGNORED_KEPT) this.ignored.shift()
  }

  private async next(): Promise<void> {
    const job = this.current ? undefined : this.pending.shift()
    if (!job) return
    this.current = { job, kill: new AbortController() }
    try {
      await this.run(job, this.current.kill.signal)
    } catch {
      // Only the draft id is logged: a failure here may carry the text (D-32, security F-9).
      console.error('Classification could not finish for draft', job.id)
    } finally {
      this.current = undefined
      void this.next()
    }
  }

  // Each run starts in a new empty folder, removed after, so no project file or CLAUDE.md is near it (D-32).
  private async run(job: ClassifyJob, kill: AbortSignal): Promise<void> {
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-classify-'))
    // The queue's own timer, beside the spawn's: a Claude that misses its limit still frees the queue (D-32, F-8).
    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), this.options.timeoutMs)
    const signal = AbortSignal.any([timeout.signal, kill])
    try {
      const outcome = await classifyNow(job, this.claude, { cwd, timeoutMs: this.options.timeoutMs, signal })
      if (outcome === 'ignored') this.recordIgnored(job.id)
      if (outcome === 'answered' || outcome === 'ignored') this.failuresInARow = 0
      if (outcome === 'failed') await this.countFailure()
    } finally {
      clearTimeout(timer)
      await rm(cwd, { recursive: true, force: true })
    }
  }

  // The third failure in a row pauses the queue; every waiting draft becomes not classified (D-35).
  private async countFailure(): Promise<void> {
    this.failuresInARow += 1
    if (this.failuresInARow < FAILURES_TO_PAUSE) return
    this.failuresInARow = 0
    this.pausedUntil = Date.now() + PAUSE_MS
    const waiting = this.pending.splice(0)
    for (const job of waiting) await failWaiting(job.store, job.id)
  }
}
