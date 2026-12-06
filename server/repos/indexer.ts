import { ChunkPool } from './chunkPool.ts'
import { readRepoFiles } from './files.ts'
import type { RepoFile } from './files.ts'
import type { IndexDb, NewChunk } from './indexDb.ts'

// Security F-3: a repo is capped at 100k chunks (files and bytes are capped by readRepoFiles); past
// the cap the rest is left out and the repo is still ready with what fits.
export const MAX_CHUNKS = 100_000

// Indexes one followed repo's copy, off the request that followed or refreshed it (design D-8):
// reads the files D-12 keeps, chunks each in the chunk worker (a file that fails or takes over 5 s
// is skipped), and writes the chunks; the repo ends ready, or failed when anything throws. It only
// reads bytes; nothing in the copy is run (design DoD-2).
export async function indexRepo(db: IndexDb, id: string, folder: string, pool = new ChunkPool()): Promise<void> {
  try {
    const files = await readRepoFiles(folder)
    await db.writeChunks(id, files.length, await chunkFiles(files, pool))
  } catch (error) {
    console.error('Indexing a repo failed.', error instanceof Error ? error.name : '') // name only (M-14)
    await db.fail(id, 'failed')
  } finally {
    await pool.close()
  }
}

// The files' chunks in order, one file at a time in the worker, up to `max` chunks in all.
export async function chunkFiles(files: RepoFile[], pool: ChunkPool, max = MAX_CHUNKS): Promise<NewChunk[]> {
  const chunks: NewChunk[] = []
  for (const file of files) {
    if (chunks.length >= max) break
    chunks.push(...((await pool.chunk(file)) ?? []).slice(0, max - chunks.length))
  }
  return chunks
}
