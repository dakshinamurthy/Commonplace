import { base64Of, store } from './api'
import type { Note } from './types'

// Folder watch's two calls to the store (server/store/folderStore.ts).

// Of these paths, the ones the store has never read (DoD-4).
export async function newFolderPaths(paths: string[]): Promise<string[]> {
  return (await store<{ paths: string[] }>('POST', '/folder/new', { paths })).paths
}

export type FolderFileAdded = { noteId?: string; draftId?: string; draftIds?: string[] }
export type FolderLink = { url: string; title: string; summary: string; tags: string[] }

// Adds what one folder file becomes and records the path as read: a markdown note, for an image a
// screenshot draft like an upload's, or for a digest one link draft per article. The store makes the id and returns it; neither id
// when the path was already read, so nothing is written twice.
export async function addFolderFile(path: string, note: Note, image?: { id: string; mime: string; data: Blob }, links?: FolderLink[]): Promise<FolderFileAdded> {
  const attachment = image && { mime: image.mime, base64: await base64Of(image.data) }
  const { title, text, tags, urls, source } = note
  return store<FolderFileAdded>('POST', '/folder/files', { path, note: { title, text, tags, urls, source }, attachment, links })
}
