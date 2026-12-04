import { type Attachment, writeAttachment, writeDraft } from './draftsStore.ts'
import type { Store, Tx } from './database.ts'
import { type Note, writeNote } from './notesStore.ts'
import { RequestError } from './requestError.ts'

// What the app sends for one folder file. The store makes the note from it: its own ids and times,
// unread, so a request cannot overwrite another note or choose how a note is stored.
export type FolderFileRequest = {
  path: string
  note: Pick<Note, 'title' | 'text' | 'tags' | 'urls'> & { source: 'screenshot' | 'markdown' }
  image?: { mime: string; data: Buffer }
  links?: FolderLink[] // a digest file's articles (src/folder/digest.ts)
}
export type FolderLink = { url: string; title: string; summary: string }
const MAX_LINKS = 50
const MAX_URL = 2000

const MAX_TITLE = 200
const MAX_TEXT = 1024 * 1024
const MAX_IMAGE = 10 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

// Of the files in the folder now, the ones never read before (DoD-4).
export function newPaths(store: Store, paths: string[]): Promise<string[]> {
  return store.transaction(async (tx) => {
    const read = await tx.rows("SELECT path FROM folder_file WHERE path IN (SELECT unnest(from_json($1, '[\"VARCHAR\"]')))", [JSON.stringify(paths)])
    const seen = new Set(read.map((row) => String(row.path)))
    return paths.filter((path) => !seen.has(path))
  })
}

function refuse(why: string): never {
  throw new RequestError(400, why)
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function checkNote(note: FolderFileRequest['note']): void {
  if (note?.source !== 'screenshot' && note?.source !== 'markdown') refuse('A folder note is a screenshot or a markdown file.')
  checkText(note)
  if (!strings(note.tags) || !strings(note.urls)) refuse('Tags and URLs are lists of text.')
  if (!note.urls.every((url) => /^https?:\/\//i.test(url))) refuse('Each URL must start with http:// or https://.')
}

function checkText(note: FolderFileRequest['note']): void {
  if (typeof note.title !== 'string' || note.title.length > MAX_TITLE) refuse(`A title is text of at most ${MAX_TITLE} characters.`)
  if (typeof note.text !== 'string' || note.text.length > MAX_TEXT) refuse('The text is too long.')
}

function checkImage(source: string, image: FolderFileRequest['image']): void {
  if ((source === 'screenshot') !== Boolean(image)) refuse('A screenshot note has one image; a markdown note has none.')
  if (image && (!IMAGE_TYPES.includes(image.mime) || image.data.length > MAX_IMAGE)) refuse('The image must be a PNG, JPEG or WebP under 10 MB.')
}

// Every field the note will hold is checked here; the app's own checks are not relied on.
export function checkFolderFile({ path, note, image, links }: FolderFileRequest): void {
  if (typeof path !== 'string' || path === '' || path.length > 1000) refuse('A folder file needs its path.')
  checkNote(note)
  checkImage(note.source, image)
  if (links !== undefined) checkLinks(note.source, links)
}

function checkLinks(source: string, links: unknown): void {
  if (source !== 'markdown') refuse('Only a markdown digest lists articles.')
  if (!Array.isArray(links) || links.length === 0 || links.length > MAX_LINKS) refuse(`A digest lists 1 to ${MAX_LINKS} articles.`)
  for (const link of links as Partial<FolderLink>[]) checkLink(link ?? {})
}

function checkLink({ url, title, summary }: Partial<FolderLink>): void {
  if (!isHttpUrl(url)) refuse('Each article needs an http:// or https:// address.')
  if (typeof title !== 'string' || title.trim() === '' || title.length > MAX_TITLE) refuse(`Each article needs a title of at most ${MAX_TITLE} characters.`)
  if (typeof summary !== 'string' || summary.length > MAX_URL) refuse('An article summary is text of at most 2000 characters.')
}

function isHttpUrl(url: unknown): boolean {
  return typeof url === 'string' && url.length <= MAX_URL && /^https?:\/\//i.test(url)
}

export type FolderFileAdded = { noteId?: string; draftId?: string; draftIds?: string[] }

// The item, its image and the record that the file was read go in one transaction: a file is
// either read once with its item, or not at all. A path already read changes nothing (DoD-4).
// An image lands in the inbox as a screenshot draft waiting for its text, exactly as an upload
// does (2026-12-04 request); markdown becomes a note. Either one starts unread.
// folder_file.note_id holds whichever id was made.
export async function addFolderFile(store: Store, file: FolderFileRequest): Promise<FolderFileAdded> {
  checkFolderFile(file)
  return store.transaction(async (tx) => {
    if (await tx.first('SELECT 1 FROM folder_file WHERE path = $1', [file.path])) return {}
    const now = new Date().toISOString()
    const added = await writeItems(tx, file, now)
    await tx.run('INSERT INTO folder_file VALUES ($1, $2, $3::TIMESTAMPTZ)', [file.path, added.draftId ?? added.noteId ?? added.draftIds?.[0] ?? null, now])
    return added
  })
}

function writeItems(tx: Tx, file: FolderFileRequest, now: string): Promise<FolderFileAdded> {
  if (file.links) return writeLinkDrafts(tx, file.links, now).then((draftIds) => ({ draftIds }))
  if (file.image) return writeScreenshotDraft(tx, file.image, now).then((draftId) => ({ draftId }))
  return writeMarkdownNote(tx, file.note, now).then((noteId) => ({ noteId }))
}

// A digest's articles, each the link draft + URL makes once its page is fetched: the digest
// already gives the title and why it is worth reading, so nothing is fetched.
async function writeLinkDrafts(tx: Tx, links: FolderLink[], now: string): Promise<string[]> {
  const ids: string[] = []
  for (const link of links) {
    const id = crypto.randomUUID()
    await writeDraft(tx, { id, source: 'link', title: link.title.trim(), fetchStatus: 'done', ocrText: link.summary, urls: [link.url], ocrStatus: 'done', capturedAt: now, read: false })
    ids.push(id)
  }
  return ids
}

// The same draft an upload saves (src/capture/addImage.ts): no text yet, OCR pending.
async function writeScreenshotDraft(tx: Tx, image: NonNullable<FolderFileRequest['image']>, now: string): Promise<string> {
  const attachment: Attachment = { id: crypto.randomUUID(), mime: image.mime, data: image.data }
  const id = crypto.randomUUID()
  await writeAttachment(tx, attachment)
  await writeDraft(tx, { id, source: 'screenshot', attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'pending', capturedAt: now, read: false })
  return id
}

async function writeMarkdownNote(tx: Tx, fields: FolderFileRequest['note'], now: string): Promise<string> {
  const note: Note = { ...fields, id: crypto.randomUUID(), capturedAt: now, updatedAt: now, read: false }
  await writeNote(tx, note)
  return note.id
}
