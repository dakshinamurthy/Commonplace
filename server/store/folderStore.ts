import type { Store } from './database.ts'
import { type Attachment, writeAttachment } from './draftsStore.ts'
import { type Note, writeNote } from './notesStore.ts'
import { RequestError } from './requestError.ts'

// What the app sends for one folder file. The store makes the note from it: its own ids and times,
// unread, so a request cannot overwrite another note or choose how a note is stored.
export type FolderFileRequest = {
  path: string
  note: Pick<Note, 'title' | 'text' | 'tags' | 'urls'> & { source: 'screenshot' | 'markdown' }
  image?: { mime: string; data: Buffer }
}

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
export function checkFolderFile({ path, note, image }: FolderFileRequest): void {
  if (typeof path !== 'string' || path === '' || path.length > 1000) refuse('A folder file needs its path.')
  checkNote(note)
  checkImage(note.source, image)
}

// The note, its image and the record that the file was read go in one transaction: a file is
// either read once with its note, or not at all. A path already read changes nothing (DoD-4).
// Like any new item, the note starts unread.
export async function addFolderFile(store: Store, file: FolderFileRequest): Promise<{ noteId?: string }> {
  checkFolderFile(file)
  return store.transaction(async (tx) => {
    if (await tx.first('SELECT 1 FROM folder_file WHERE path = $1', [file.path])) return {}
    const now = new Date().toISOString()
    const attachment: Attachment | undefined = file.image && { id: crypto.randomUUID(), mime: file.image.mime, data: file.image.data }
    const note: Note = { ...file.note, id: crypto.randomUUID(), attachmentId: attachment?.id, capturedAt: now, updatedAt: now, read: false }
    if (attachment) await writeAttachment(tx, attachment)
    await writeNote(tx, note)
    await tx.run('INSERT INTO folder_file VALUES ($1, $2, $3::TIMESTAMPTZ)', [file.path, note.id, now])
    return { noteId: note.id }
  })
}
