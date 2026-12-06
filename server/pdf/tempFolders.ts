import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A PDF waits for Docling as a plaintext file in its own temporary folder (security F-7). The
// folders this process made are tracked so the store can remove them when it stops, and any left
// by a crash or kill are swept when it starts again. Only `commonplace-pdf-*` folders are touched.

const PREFIX = 'commonplace-pdf-'
const live = new Set<string>()

export async function makeTempFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), PREFIX))
  live.add(folder)
  return folder
}

// Never rejects, so one failure cannot stop the conversions queued after it; it is logged.
export async function removeTempFolder(folder: string): Promise<void> {
  try {
    await rm(folder, { recursive: true, force: true })
    live.delete(folder)
  } catch (failure) {
    console.error('Could not remove a temporary PDF folder:', (failure as NodeJS.ErrnoException).code)
  }
}

export async function removeLiveTempFolders(): Promise<void> {
  await Promise.all([...live].map(removeTempFolder))
}

// At store start: nothing is converting yet, so every such folder is left over.
export async function sweepTempFolders(parent = tmpdir()): Promise<void> {
  const entries = await readdir(parent, { withFileTypes: true })
  const ours = entries.filter((entry) => entry.isDirectory() && entry.name.startsWith(PREFIX))
  await Promise.all(ours.map((entry) => removeTempFolder(join(parent, entry.name))))
}
