import type { Store } from './database.ts'
import { decodedId, RequestError } from './requestError.ts'
import { type BrowserData, counts, deleteAll, importBrowserData, importStatus } from './adminStore.ts'
import { type Draft, discardDraft, keepDraft, listDrafts, saveDraft, setDraftRead, updateDraftIfExists } from './draftsStore.ts'
import { addFolderFile, type FolderFile, newPaths } from './folderStore.ts'
import { addLink, linkedNotes, removeLink } from './linksStore.ts'
import { type Note, type NoteEdits, countNotes, deleteNote, listNotes, readNoteById, removeUrl, setNoteRead, updateNote } from './notesStore.ts'

export type Body = Record<string, unknown>
type Handler = (store: Store, params: string[], body: Body) => Promise<unknown>
type Route = { method: string; path: RegExp; handle: Handler }

const ID = '([^/]+)'

function route(method: string, path: string, handle: Handler): Route {
  return { method, path: new RegExp(`^/api/store${path.replaceAll(':id', ID)}$`), handle }
}

// Image bytes travel as base64 inside JSON; the store keeps them as a BLOB.
type WireAttachment = { id: string; mime: string; base64: string }
function attachmentOf(wire: WireAttachment | undefined) {
  return wire && { id: wire.id, mime: wire.mime, data: Buffer.from(wire.base64, 'base64') }
}

// The store's JSON API. Every write the app makes goes through one of these, into DuckDB only.
export const ROUTES: Route[] = [
  route('GET', '/notes', (store) => listNotes(store)),
  route('GET', '/notes/count', async (store) => ({ count: await countNotes(store) })),
  route('GET', '/notes/:id', async (store, [id]) => (await readNoteById(store, id!)) ?? null),
  route('PUT', '/notes/:id', (store, [id], body) => updateNote(store, id!, editsOf(body))),
  route('DELETE', '/notes/:id', (store, [id]) => deleteNote(store, id!)),
  route('POST', '/notes/:id/remove-url', (store, [id], body) => removeUrl(store, id!, String(body.url))),
  route('POST', '/notes/:id/read', (store, [id], body) => setNoteRead(store, id!, body.read === true)),
  route('GET', '/notes/:id/links', (store, [id]) => linkedNotes(store, id!, 'from')),
  route('GET', '/notes/:id/backlinks', (store, [id]) => linkedNotes(store, id!, 'to')),
  route('POST', '/links', (store, _, body) => addLink(store, String(body.fromId), String(body.toId), String(body.reason))),
  route('DELETE', '/links/:id/:id', async (store, [from, to]) => removeLink(store, from!, to!)),
  route('GET', '/drafts', (store) => listDrafts(store)),
  route('POST', '/drafts', (store, _, body) => saveDraft(store, body.draft as Draft, attachmentOf(body.attachment as WireAttachment | undefined))),
  route('PATCH', '/drafts/:id', async (store, [id], body) => ({ updated: await updateDraftIfExists(store, id!, body.fields as never) })),
  route('POST', '/drafts/:id/read', async (store, [id], body) => ({ updated: await setDraftRead(store, id!, body.read === true) })),
  route('POST', '/drafts/:id/keep', (store, [id], body) => keepDraft(store, id!, body.fields as never)),
  route('DELETE', '/drafts/:id', (store, [id]) => discardDraft(store, id!)),
  route('POST', '/delete-all', (store) => deleteAll(store)),
  route('GET', '/counts', (store) => counts(store)),
  route('GET', '/import', (store) => importStatus(store)),
  route('POST', '/folder/new', async (store, _, body) => ({ paths: await newPaths(store, stringsOf(body.paths)) })),
  route('POST', '/folder/files', (store, _, body) => addFolderFile(store, folderFileOf(body))),
  route('POST', '/import', (store, _, body) => importBrowserData(store, importedOf(body))),
]

// An edit carries only the fields a user edits; the read flag has its own route.
function editsOf(body: Body): Partial<NoteEdits> {
  const { title, text, tags, urls } = (body.fields ?? {}) as Partial<NoteEdits>
  return Object.fromEntries(Object.entries({ title, text, tags, urls }).filter(([, value]) => value !== undefined))
}

function stringsOf(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new RequestError(400, 'Send a list of paths.')
  return value
}

// A folder note is a screenshot (with its image) or a markdown file; nothing else is accepted.
function folderFileOf(body: Body): FolderFile {
  const note = body.note as Note | undefined
  if (typeof body.path !== 'string' || !note || (note.source !== 'screenshot' && note.source !== 'markdown')) {
    throw new RequestError(400, 'Send a folder file: a path and a screenshot or markdown note.')
  }
  return { path: body.path, note, attachment: attachmentOf(body.attachment as WireAttachment | undefined) }
}

function importedOf(body: Body): BrowserData {
  const attachments = (body.attachments as WireAttachment[]).map((wire) => attachmentOf(wire)!)
  return { ...(body as Omit<BrowserData, 'attachments'>), attachments }
}

export function findRoute(method: string, path: string): { handle: Handler; params: string[] } | undefined {
  for (const candidate of ROUTES) {
    const match = candidate.method === method ? candidate.path.exec(path) : null
    if (match) return { handle: candidate.handle, params: match.slice(1).map(decodedId) }
  }
  return undefined
}
