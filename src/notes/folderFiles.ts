import { base64Of, store } from './api'
import type { Note } from './types'

// Folder watch's two calls to the store (server/store/folderStore.ts).

// Of these paths, the ones the store has never read (DoD-4).
export async function newFolderPaths(paths: string[]): Promise<string[]> {
  return (await store<{ paths: string[] }>('POST', '/folder/new', { paths })).paths
}

// Adds the note made from one folder file, with its image if it has one, and records the path as
// read. The store gives the note its id and returns it; undefined when the path was already read,
// so nothing is written twice.
export async function addFolderFile(path: string, note: Note, image?: { id: string; mime: string; data: Blob }): Promise<string | undefined> {
  const attachment = image && { mime: image.mime, base64: await base64Of(image.data) }
  const { title, text, tags, urls, source } = note
  return (await store<{ noteId?: string }>('POST', '/folder/files', { path, note: { title, text, tags, urls, source }, attachment })).noteId
}
