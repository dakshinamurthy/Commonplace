import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Design D-9 / security F-2: a small pack can expand to many GB, or millions of tiny files, before
// git finishes, so the folder git writes into is measured every second while it runs and git is
// killed (its signal aborted) as soon as either limit is passed.
export const MAX_BYTES = 200 * 1024 * 1024 // spike decision, 2026-12-05
export const MAX_FILES = 100_000
const EVERY_MS = 1000
const BATCH = 256 // lstat calls at once, so a big folder is measured well inside a second

export interface Usage {
  bytes: number
  files: number // every entry, folders included, as each costs an inode
}

export function overLimit(usage: Usage): boolean {
  return usage.bytes > MAX_BYTES || usage.files > MAX_FILES
}

// Runs `work` with a signal that aborts once the folder is over a limit; answers the folder's
// usage when the work ends, measured once more so a fast git is checked too.
export async function watched(folder: string, work: (signal: AbortSignal) => Promise<unknown>): Promise<Usage> {
  const stop = new AbortController()
  let failed: unknown
  let measuring = false
  const timer = setInterval(() => {
    if (measuring) return
    measuring = true
    folderUsage(folder)
      .then((usage) => overLimit(usage) && stop.abort())
      .catch((error: unknown) => {
        failed = error // can't measure, so git doesn't go on unwatched
        stop.abort()
      })
      .finally(() => (measuring = false))
  }, EVERY_MS)
  try {
    await work(stop.signal).catch((error: unknown) => {
      if (!stop.signal.aborted) throw error // killed for size: the usage below says why
    })
  } finally {
    clearInterval(timer)
  }
  if (failed) throw failed
  return folderUsage(folder)
}

// Disk blocks (or the apparent size, if larger, as a sparse file is still read whole by the
// indexer) and entries, never following links; stops counting once past a limit. A folder git
// hasn't made yet, or a file it removed mid-walk, counts as nothing.
export async function folderUsage(folder: string): Promise<Usage> {
  const usage = { bytes: 0, files: 0 }
  const waiting = [folder]
  for (let next = waiting.pop(); next !== undefined && !overLimit(usage); next = waiting.pop()) {
    const entries = (await readdir(next, { withFileTypes: true }).catch(ifMissing)) ?? []
    usage.files += entries.length // counted before any lstat, so a file-count bomb is caught fast
    for (let at = 0; at < entries.length && !overLimit(usage); at += BATCH) {
      const paths = entries.slice(at, at + BATCH).map((entry) => join(next, entry.name))
      usage.bytes += await diskBytes(paths)
    }
    for (const entry of entries) if (entry.isDirectory()) waiting.push(join(next, entry.name))
  }
  return usage
}

async function diskBytes(paths: string[]): Promise<number> {
  const all = await Promise.all(paths.map((path) => lstat(path).catch(ifMissing)))
  return all.reduce((sum, stats) => sum + (stats ? Math.max(stats.size, stats.blocks * 512) : 0), 0)
}

function ifMissing(error: unknown): undefined {
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
  throw error
}
