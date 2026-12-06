import { ChunkPool } from './chunkPool.ts'
import { readRepoFiles } from './files.ts'
import type { RepoFile } from './files.ts'
import { FtsUnavailable, type IndexDb, type Job, type NewChunk } from './indexDb.ts'

// Security F-3: a repo is capped at 100k chunks (files and bytes are capped by readRepoFiles); past
// the cap the rest is left out and the repo is still ready with what fits.
export const MAX_CHUNKS = 100_000

// Indexes one followed repo's copy, off the request that followed or refreshed it (design D-8):
// reads the files D-12 keeps, chunks each in the chunk worker (a file that fails or takes over 5 s
// is skipped), and writes the chunks; the repo ends ready, or failed when anything throws
// (`fts-unavailable` when full-text search can't load, design D-5). It only
// reads bytes; nothing in the copy is run (design DoD-2). An abort (Unfollow, shutdown) stops it
// between files and writes nothing; every write is checked against the job's claim (security F-5).
export async function indexRepo(db: IndexDb, job: Job, folder: string, signal: AbortSignal): Promise<void> {
  const pool = new ChunkPool()
  try {
    const files = await readRepoFiles(folder)
    const chunks = await chunkFiles(files, pool, MAX_CHUNKS, signal)
    if (!signal.aborted) await db.writeChunks(job, files.length, chunks)
  } catch (error) {
    if (signal.aborted) return
    console.error('Indexing a repo failed.', error instanceof Error ? error.name : '') // name only (M-14)
    await db.settle(job, 'failed', error instanceof FtsUnavailable ? 'fts-unavailable' : 'failed')
  } finally {
    await pool.close()
  }
}

// The files' chunks in order, one file at a time in the worker, up to `max` chunks in all.
export async function chunkFiles(files: RepoFile[], pool: ChunkPool, max = MAX_CHUNKS, signal?: AbortSignal): Promise<NewChunk[]> {
  const chunks: NewChunk[] = []
  for (const file of files) {
    if (chunks.length >= max || signal?.aborted) break
    chunks.push(...((await pool.chunk(file)) ?? []).slice(0, max - chunks.length))
  }
  return chunks
}
