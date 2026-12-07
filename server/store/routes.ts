import type { Store } from './database.ts'
import { decodedId, RequestError, uuidOf } from './requestError.ts'
import { type BrowserData, counts, deleteAll, importBrowserData, importStatus } from './adminStore.ts'
import { type Draft, type DraftFields, discardDraft, keepDraft, listDrafts, saveDraft, setDraftRead, updateDraftIfExists } from './draftsStore.ts'
import { importDrafts, importedDraftsOf } from './importDrafts.ts'
import { askAboutPdf } from '../pdf/ask.ts'
import { askCollection, startLearning } from '../learn/learn.ts'
import { deleteLearning, type LearningEdits, listLearning, readLearning, updateLearning } from '../learn/learnStore.ts'
import { readPdfDocument } from '../pdf/pdfStore.ts'
import { claudeCli } from './claude.ts'
import { readClassifications, startClassifying } from './classify.ts'
import { ClassifyQueue } from './classifyQueue.ts'
import { addFolderFile, type FolderFileRequest, newPaths } from './folderStore.ts'
import { addLink, linkedNotes, removeLink } from './linksStore.ts'
import { type NoteEdits, countNotes, deleteNote, listNotes, pdfTexts, readNoteById, removeUrl, setNoteRead, updateNote } from './notesStore.ts'

export type Body = Record<string, unknown>
type Handler = (store: Store, params: string[], body: Body, query: URLSearchParams) => Promise<unknown>
// `maxBody` caps a route's request body below the store's 25 MB (D-36).
type Route = { method: string; path: RegExp; handle: Handler; maxBody?: number }

const ID = '([^/]+)'

function route(method: string, path: string, handle: Handler, maxBody?: number): Route {
  return { method, path: new RegExp(`^/api/store${path.replaceAll(':id', ID)}$`), handle, maxBody }
}

const CLASSIFY_BODY = 64 * 1024
const MAX_IDS = 200

// Image bytes travel as base64 inside JSON; the store keeps them as a BLOB.
type WireAttachment = { id: string; mime: string; base64: string }
function attachmentOf(wire: WireAttachment | undefined) {
  return wire && { id: wire.id, mime: wire.mime, data: Buffer.from(wire.base64, 'base64') }
}

// The store's JSON API. Every write the app makes goes through one of these, into DuckDB only.
// One Claude for the whole server: the real CLI, or the stand-in COMMONPLACE_CLAUDE names.
const claude = claudeCli()
// One classification at a time for the whole server, 30 s each, 20 waiting (D-2, D-32, D-35).
export const classifyQueue = new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })

export const ROUTES: Route[] = [
  route('GET', '/notes', (store) => listNotes(store)),
  route('GET', '/notes/count', async (store) => ({ count: await countNotes(store) })),
  // Before '/notes/:id', so 'pdf-text' is never read as a note id.
  route('GET', '/notes/pdf-text', (store) => pdfTexts(store)),
  route('GET', '/notes/:id', async (store, [id]) => (await readNoteById(store, id!)) ?? null),
  route('PUT', '/notes/:id', (store, [id], body) => updateNote(store, id!, editsOf(body))),
  route('DELETE', '/notes/:id', (store, [id]) => deleteNote(store, id!)),
  route('POST', '/notes/:id/remove-url', (store, [id], body) => removeUrl(store, id!, String(body.url))),
  route('POST', '/notes/:id/read', (store, [id], body) => setNoteRead(store, id!, body.read === true)),
  route('GET', '/notes/:id/links', (store, [id]) => linkedNotes(store, id!, 'from')),
  route('GET', '/notes/:id/backlinks', (store, [id]) => linkedNotes(store, id!, 'to')),
  route('GET', '/notes/:id/pdf', async (store, [id]) => (await readPdfDocument(store, id!)) ?? null),
  route('POST', '/notes/:id/ask', (store, [id], body) => askAboutPdf(store, id!, body.question, claude)),
  route('POST', '/links', (store, _, body) => addLink(store, String(body.fromId), String(body.toId), String(body.reason))),
  route('DELETE', '/links/:id/:id', async (store, [from, to]) => removeLink(store, from!, to!)),
  route('GET', '/drafts', (store) => listDrafts(store)),
  route('POST', '/drafts', (store, _, body) => saveDraft(store, draftOf(body.draft), attachmentOf(body.attachment as WireAttachment | undefined))),
  route('POST', '/drafts/import', (store, _, body) => importDrafts(store, importedDraftsOf(body))),
  route('PATCH', '/drafts/:id', async (store, [id], body) => ({ updated: await updateDraftIfExists(store, id!, draftFieldsOf(body.fields)) })),
  route('POST', '/drafts/:id/read', async (store, [id], body) => ({ updated: await setDraftRead(store, id!, body.read === true) })),
  route('GET', '/drafts/classification', (store, _, __, query) => readClassifications(store, idsOf(query), classifyQueue)),
  route('POST', '/drafts/:id/classify', async (store, [id], body) => {
    emptyBody(body)
    return startClassifying(store, classifyQueue, uuidOf(id!))
  }, CLASSIFY_BODY),
  // Keep, Discard and Delete all cancel the draft's classification first, so no run outlives it (D-12, D-26).
  route('POST', '/drafts/:id/keep', (store, [id], body) => {
    classifyQueue.cancel(id!)
    return keepDraft(store, id!, editsOf(body) as NoteEdits, body.asPrompts === true)
  }),
  route('DELETE', '/drafts/:id', (store, [id]) => {
    classifyQueue.cancel(id!)
    return discardDraft(store, id!)
  }),
  route('POST', '/delete-all', (store) => {
    classifyQueue.cancelAll()
    return deleteAll(store)
  }),
  // Ask and Learn over the whole collection (ask-collection spike).
  route('POST', '/ask', (store, _, body) => askCollection(store, body.question, claude)),
  route('GET', '/learning', (store) => listLearning(store)),
  route('POST', '/learning', (store, _, body) => startLearning(store, body, claude)),
  route('GET', '/learning/:id', async (store, [id]) => (await readLearning(store, uuidOf(id!))) ?? null),
  route('PATCH', '/learning/:id', (store, [id], body) => updateLearning(store, uuidOf(id!), learningEditsOf(body))),
  route('DELETE', '/learning/:id', (store, [id]) => deleteLearning(store, uuidOf(id!))),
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

// Only the queue writes `classification` and `prompts` (D-31): every draft writer below picks the
// fields a client may set, so a body's copy of them is dropped.
type SavedDraft = Omit<Draft, 'read' | 'classification' | 'prompts'>
const DRAFT_KEYS = ['id', 'source', 'attachmentId', 'title', 'fetchStatus', 'ocrText', 'urls', 'ocrStatus', 'capturedAt', 'tags'] as const
const DRAFT_FIELD_KEYS = ['ocrText', 'urls', 'ocrStatus', 'title', 'fetchStatus', 'tags'] as const

function picked(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]))
}

function draftOf(value: unknown): SavedDraft {
  return picked(value, DRAFT_KEYS) as SavedDraft
}

function draftFieldsOf(value: unknown): DraftFields {
  return picked(value, DRAFT_FIELD_KEYS) as DraftFields
}

// Classify takes no fields: the text sent is the draft's stored text, never the request's (D-31).
function emptyBody(body: Body): void {
  if (Object.keys(body).length > 0) throw new RequestError(400, 'Classify takes no fields.')
}

function idsOf(query: URLSearchParams): string[] {
  const ids = (query.get('ids') ?? '').split(',').filter(Boolean)
  if (ids.length > MAX_IDS) throw new RequestError(400, 'Ask for fewer drafts.')
  return ids.map(uuidOf)
}

function stringsOf(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new RequestError(400, 'Send a list of paths.')
  return value
}

// The body as sent; folderStore checks every field before anything is written.
function folderFileOf(body: Body): FolderFileRequest {
  const image = body.attachment as { mime?: unknown; base64?: unknown } | undefined
  if (image && (typeof image.mime !== 'string' || typeof image.base64 !== 'string')) throw new RequestError(400, 'Send the image as its type and base64 bytes.')
  return { path: body.path as string, note: body.note as FolderFileRequest['note'], image: image && { mime: image.mime as string, data: Buffer.from(image.base64 as string, 'base64') }, links: body.links as FolderFileRequest['links'] }
}

const STATUSES = ['to start', 'in progress', 'completed']
const MAX_TAGS = 20
const MAX_TAG = 40

// Only the user's own progress and tags can change; the content is Claude's, checked once.
function learningEditsOf(body: Body): LearningEdits {
  const edits: LearningEdits = {}
  if (body.status !== undefined) {
    if (!STATUSES.includes(String(body.status))) throw new RequestError(400, 'Status is to start, in progress or completed.')
    edits.status = body.status as LearningEdits['status']
  }
  if (body.tags !== undefined) edits.tags = tagsOf(body.tags)
  if (body.done !== undefined) edits.done = indexesOf(body.done)
  if (body.position !== undefined) edits.position = indexesOf([body.position])[0]
  return edits
}

function tagsOf(value: unknown): string[] {
  const tags = Array.isArray(value) ? value.map((tag) => String(tag).trim().toLowerCase().replace(/^#/, '')) : undefined
  if (!tags || tags.length > MAX_TAGS || tags.some((tag) => !tag || tag.length > MAX_TAG)) throw new RequestError(400, `Send at most ${MAX_TAGS} tags of at most ${MAX_TAG} characters.`)
  return [...new Set(tags)]
}

function indexesOf(value: unknown): number[] {
  if (!Array.isArray(value) || value.length > 20 || !value.every((n) => Number.isInteger(n) && n >= 0 && n < 20)) throw new RequestError(400, 'Send lesson or card numbers.')
  return [...new Set(value as number[])]
}

function importedOf(body: Body): BrowserData {
  const attachments = (body.attachments as WireAttachment[]).map((wire) => attachmentOf(wire)!)
  return { ...(body as Omit<BrowserData, 'attachments'>), attachments }
}

export function findRoute(method: string, path: string): { handle: Handler; params: string[]; maxBody?: number } | undefined {
  for (const candidate of ROUTES) {
    const match = candidate.method === method ? candidate.path.exec(path) : null
    if (match) return { handle: candidate.handle, params: match.slice(1).map(decodedId), maxBody: candidate.maxBody }
  }
  return undefined
}
