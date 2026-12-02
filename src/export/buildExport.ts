import JSZip from 'jszip'
import { getAttachment, linksFrom, listNotes, safeHttpUrl } from '../notes'
import type { Attachment, Note } from '../notes'
import { encodeLinkTarget, escapeBody, escapeLinkText, frontMatterValue } from './escape'
import { assignFilenames } from './safeFilename'

export type ExportResult = { ok: true; zip: Uint8Array; count: number } | { ok: false; message: string }

const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// The zip of every note (R-010, D-8): one `.md` per note with front matter, standard relative links
// to the notes it links to, and its image under `attachments/`. Oldest note first, so a note keeps
// its file name when newer notes are added. Only `notes` read functions are used.
export async function buildExport(): Promise<ExportResult> {
  const notes = (await listNotes()).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt))
  if (notes.length === 0) return { ok: false, message: 'There are no notes to export.' }
  const filenames = assignFilenames(notes.map((note) => note.title))
  const fileOf = new Map(notes.map((note, index) => [note.id, filenames[index] as string]))
  const zip = new JSZip()
  for (const note of notes) {
    const imagePath = await addImage(zip, await getAttachment(note.attachmentId))
    const linked = await linksFrom(note.id)
    const links = linked.flatMap((other) => linkLine(other, fileOf.get(other.id)))
    zip.file(fileOf.get(note.id) as string, noteFile(note, imagePath, links), { createFolders: false })
  }
  return { ok: true, zip: await zip.generateAsync({ type: 'uint8array' }), count: notes.length }
}

// The image goes in as `attachments/<uuid>.<ext>`, the extension from the type the upload check
// found (M-4). An id that is not a UUID is replaced, so the path is always a plain name.
async function addImage(zip: JSZip, attachment: Attachment | undefined): Promise<string | undefined> {
  if (!attachment) return undefined
  const name = UUID.test(attachment.id) ? attachment.id : crypto.randomUUID()
  const path = `attachments/${name}.${EXTENSIONS[attachment.mime]}`
  zip.file(path, await attachment.data.arrayBuffer(), { createFolders: false })
  return path
}

function linkLine(other: Note, filename: string | undefined): string[] {
  if (filename === undefined) return []
  return [`- [${escapeLinkText(other.title)}](${encodeLinkTarget(filename)})`]
}

function noteFile(note: Note, imagePath: string | undefined, links: string[]): string {
  const image = imagePath ? `![](${imagePath})\n\n` : ''
  const linkSection = links.length > 0 ? `\n## Links\n\n${links.join('\n')}\n` : ''
  return `${frontMatter(note)}\n${image}${escapeBody(note.text)}\n${linkSection}`
}

// Exactly four keys, each value written by `frontMatterValue` so no value can add a key (M-3).
// `source` is the first web address that passes the same check as every link in the app (M-7).
function frontMatter(note: Note): string {
  const source = note.urls.map(safeHttpUrl).find((url) => url !== undefined) ?? ''
  const lines = [
    `title: ${frontMatterValue(note.title)}`,
    `tags: ${frontMatterValue(note.tags)}`,
    `captured: ${frontMatterValue(note.capturedAt)}`,
    `source: ${frontMatterValue(source)}`,
  ]
  return `---\n${lines.join('\n')}\n---\n`
}
