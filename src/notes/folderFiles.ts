import { base64Of, store } from './api'
import type { Note } from './types'

// Folder watch's two calls to the store (server/store/folderStore.ts).

// Of these paths, the ones the store has never read (DoD-4).
export async function newFolderPaths(paths: string[]): Promise<string[]> {
  return (await store<{ paths: string[] }>('POST', '/folder/new', { paths })).paths
}

// Adds the note made from one folder file, with its image if it has one, and records the path as
// read. `added` is false when the path was already read: nothing is written twice.
export async function addFolderFile(path: string, note: Note, image?: { id: string; mime: string; data: Blob }): Promise<boolean> {
  const attachment = image && { id: image.id, mime: image.mime, base64: await base64Of(image.data) }
  return (await store<{ added: boolean }>('POST', '/folder/files', { path, note, attachment })).added
}
