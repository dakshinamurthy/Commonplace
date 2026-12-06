import { chmod, mkdir } from 'node:fs/promises'

// Security F-10: clones and the chunk index are the user's private files. mkdir's mode only applies
// to a folder it creates, so an older, looser folder is tightened too.
export async function privateFolder(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 })
  await chmod(path, 0o700)
}

