import { lineChunks } from './chunker.ts'
import { readRepoFiles } from './files.ts'
import type { IndexDb } from './indexDb.ts'

// Indexes one followed repo's copy, off the request that followed or refreshed it (design D-8):
// reads the files D-12 keeps, chunks them, and writes the chunks; the repo ends ready, or failed
// when anything throws. It only reads bytes; nothing in the copy is run (design DoD-2).
export async function indexRepo(db: IndexDb, id: string, folder: string): Promise<void> {
  try {
    const files = await readRepoFiles(folder)
    await db.writeChunks(id, files.length, files.flatMap(lineChunks))
  } catch (error) {
    console.error('Indexing a repo failed.', error instanceof Error ? error.name : '') // name only (M-14)
    await db.fail(id, 'failed')
  }
}
