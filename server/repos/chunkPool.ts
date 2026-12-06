import { Worker } from 'node:worker_threads'
import type { ChunkReply } from './chunkWorker.ts'
import type { RepoFile } from './files.ts'
import type { NewChunk } from './indexDb.ts'

// Runs the chunker in one worker thread with memory limits and a per-file timeout (security F-3).
// A file that times out, fails or crashes the worker gives `undefined` and is skipped; the worker is
// replaced for the next file.
export const FILE_TIMEOUT_MS = 5000
const LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 }
const WORKER = new URL('./chunkWorker.ts', import.meta.url)

export class ChunkPool {
  private worker?: Worker
  private readonly timeoutMs: number

  constructor(timeoutMs = FILE_TIMEOUT_MS) {
    this.timeoutMs = timeoutMs
  }

  chunk(file: RepoFile): Promise<NewChunk[] | undefined> {
    this.worker ??= new Worker(WORKER, { resourceLimits: LIMITS })
    const worker = this.worker
    return new Promise((resolve) => {
      const finish = (chunks: NewChunk[] | undefined, broken: boolean) => {
        clearTimeout(timer)
        worker.off('message', onMessage).off('error', onError).off('exit', onExit)
        if (broken) this.drop(worker).catch((error: unknown) => console.error('Could not stop the chunk worker.', error instanceof Error ? error.name : ''))
        resolve(chunks)
      }
      const onMessage = (reply: ChunkReply) => finish('chunks' in reply ? reply.chunks : undefined, false)
      const onError = (error: Error) => {
        console.error('The chunk worker failed.', error.name)
        finish(undefined, true)
      }
      const onExit = () => finish(undefined, true)
      const timer = setTimeout(() => finish(undefined, true), this.timeoutMs)
      worker.on('message', onMessage).on('error', onError).on('exit', onExit)
      worker.postMessage(file)
    })
  }

  async close(): Promise<void> {
    if (this.worker) await this.drop(this.worker)
  }

  private async drop(worker: Worker): Promise<void> {
    if (this.worker === worker) this.worker = undefined
    await worker.terminate()
  }
}
