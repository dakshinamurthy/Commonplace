import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Claude } from './claude.ts'
import { classifyNow } from './classify.ts'
import type { Store } from './database.ts'

// The store server's classification queue (technical-design.md D-2, D-32): one `claude` run at a
// time, first in first out, at most `maxPending` waiting. It lives in the server rather than the
// page, so a reload or a second tab neither loses nor doubles a run.
export type QueueOptions = { timeoutMs: number; maxPending: number }
type Job = { store: Store; id: string }

// How many ignored ids are remembered for the classification read; lost on restart (D-16).
const IGNORED_KEPT = 200

export class ClassifyQueue {
  private readonly claude: Claude
  private readonly options: QueueOptions
  private readonly pending: Job[] = []
  private running = false
  private readonly ignored: string[] = []

  constructor(claude: Claude, options: QueueOptions) {
    this.claude = claude
    this.options = options
  }

  isFull(): boolean {
    return this.pending.length >= this.options.maxPending
  }

  enqueue(store: Store, id: string): 'queued' | 'full' {
    if (this.isFull()) return 'full'
    this.pending.push({ store, id })
    void this.next()
    return 'queued'
  }

  wasIgnored(id: string): boolean {
    return this.ignored.includes(id)
  }

  recordIgnored(id: string): void {
    this.ignored.push(id)
    if (this.ignored.length > IGNORED_KEPT) this.ignored.shift()
  }

  private async next(): Promise<void> {
    const job = this.running ? undefined : this.pending.shift()
    if (!job) return
    this.running = true
    try {
      await this.run(job)
    } catch {
      // Only the draft id is logged: a failure here may carry the text (D-32, security F-9).
      console.error('Classification could not finish for draft', job.id)
    } finally {
      this.running = false
      void this.next()
    }
  }

  // Each run starts in a new empty folder, removed after, so no project file or CLAUDE.md is near it (D-32).
  private async run(job: Job): Promise<void> {
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-classify-'))
    // The queue's own timer, beside the spawn's: a Claude that misses its limit still frees the queue (D-32, F-8).
    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), this.options.timeoutMs)
    try {
      const dropped = await classifyNow(job.store, job.id, this.claude, { cwd, timeoutMs: this.options.timeoutMs, signal: timeout.signal })
      if (dropped) this.recordIgnored(job.id)
    } finally {
      clearTimeout(timer)
      await rm(cwd, { recursive: true, force: true })
    }
  }
}
