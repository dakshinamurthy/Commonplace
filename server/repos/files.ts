import { constants, type Dirent } from 'node:fs'
import { type FileHandle, open, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// The files of a followed repo that get indexed (design D-12), read as text and nothing else: no
// file is ever required, imported or run (design DoD-2).
export interface RepoFile {
  path: string // relative to the repo root, `/`-separated
  text: string
}

export const MAX_FILE_BYTES = 1024 * 1024
// Per-repo caps (security F-3): the walk stops at whichever comes first, and what was read is indexed.
export const MAX_FILES = 20_000
export const MAX_TEXT_BYTES = 50 * 1024 * 1024

const SKIPPED_FOLDERS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'coverage'])
const LOCKFILES = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'Cargo.lock', 'Gemfile.lock', 'poetry.lock', 'Pipfile.lock', 'composer.lock', 'go.sum'])

// Security F-8: a link or special file planted in the copy is never followed. Only entries that are
// regular files are read, opened with O_NOFOLLOW (a file swapped for a link in between fails to
// open) and O_NONBLOCK (one swapped for a FIFO can't stall the walk), and checked again once open.
const OPEN_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

export async function readRepoFiles(root: string, caps = { files: MAX_FILES, bytes: MAX_TEXT_BYTES }): Promise<RepoFile[]> {
  const files: RepoFile[] = []
  let bytes = 0
  const keep = (path: string, text: string | undefined) => {
    if (text === undefined || bytes + Buffer.byteLength(text) > caps.bytes) return
    bytes += Buffer.byteLength(text)
    files.push({ path, text })
  }
  const folders = ['']
  for (let folder = folders.pop(); folder !== undefined && files.length < caps.files; folder = folders.pop()) {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isDirectory() && !SKIPPED_FOLDERS.has(entry.name)) folders.push(path)
      if (files.length < caps.files) keep(path, await entryText(root, path, entry))
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

function entryText(root: string, path: string, entry: Dirent): Promise<string | undefined> {
  return entry.isFile() && indexable(entry.name) ? readText(join(root, path)) : Promise.resolve(undefined)
}

function indexable(name: string): boolean {
  return !LOCKFILES.has(name) && !name.endsWith('.lock') && !name.endsWith('.min.js')
}

// The file's text, or undefined for one that is too big, binary (has a NUL byte) or no longer a
// regular file. A file that vanished or became a link since the walk is skipped too.
async function readText(path: string): Promise<string | undefined> {
  const file = await open(path, OPEN_FLAGS).catch(skippedOpen)
  if (!file) return undefined
  try {
    return await textOf(file)
  } finally {
    await file.close()
  }
}

async function textOf(file: FileHandle): Promise<string | undefined> {
  const stats = await file.stat()
  if (!stats.isFile() || stats.size > MAX_FILE_BYTES) return undefined
  const bytes = await file.readFile()
  if (bytes.length > MAX_FILE_BYTES || bytes.includes(0)) return undefined
  return bytes.toString('utf8')
}

// ELOOP: the path became a link (O_NOFOLLOW); ENOENT: it was removed. Anything else is a real failure.
function skippedOpen(error: NodeJS.ErrnoException): undefined {
  if (error.code === 'ELOOP' || error.code === 'ENOENT') return undefined
  throw error
}
