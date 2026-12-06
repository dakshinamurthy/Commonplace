import type { Store } from '../store/database.ts'
import { type Note, type PdfStatus, readNote, writeNote } from '../store/notesStore.ts'
import type { Converted, Part } from './docling.ts'

// A PDF is one note holding all its parts (the user's choice). The note appears at once, unread
// and converting, and fills in when Docling is done. Its text is every part with its heading
// path, so search and Related find it; the parts themselves are kept for the note page and Claude.

export type PdfDocument = { status: PdfStatus; fileName: string; pages: number | undefined; parts: Part[] }
export type Started = { noteId?: string }

const MAX_TITLE = 200

export function titleOfFile(fileName: string): string {
  return (fileName.replace(/\.pdf$/i, '').trim() || 'Untitled PDF').slice(0, MAX_TITLE)
}

// Folder watch: a path already read is never read again (folder-watch DoD-4), so nothing starts.
export function startPdfNote(store: Store, fileName: string, folderPath?: string): Promise<Started> {
  return store.transaction(async (tx) => {
    if (folderPath && (await tx.first('SELECT 1 FROM folder_file WHERE path = $1', [folderPath]))) return {}
    const now = new Date().toISOString()
    const note: Note = { id: crypto.randomUUID(), title: titleOfFile(fileName), text: '', tags: [], urls: [], source: 'pdf', capturedAt: now, updatedAt: now, read: false }
    await writeNote(tx, note)
    await tx.run("INSERT INTO pdf_document VALUES ($1, $2, 'converting', NULL, NULL)", [note.id, fileName])
    if (folderPath) await tx.run('INSERT INTO folder_file VALUES ($1, $2, $3::TIMESTAMPTZ)', [folderPath, note.id, now])
    return { noteId: note.id }
  })
}

export function searchTextOf(parts: Part[]): string {
  return parts.map((part) => [part.headings.join(' › '), part.text].filter(Boolean).join('\n')).join('\n\n')
}

// Fills the note in. A note deleted while it was converting stays deleted.
export function finishPdfNote(store: Store, id: string, converted: Converted): Promise<void> {
  return store.transaction(async (tx) => {
    const note = await readNote(tx, id)
    if (!note) return
    if (converted.kind === 'notext') return void (await tx.run("UPDATE pdf_document SET status = 'notext' WHERE note_id = $1", [id]))
    const title = converted.title ? converted.title.slice(0, MAX_TITLE) : note.title
    await writeNote(tx, { ...note, title, text: searchTextOf(converted.parts), updatedAt: new Date().toISOString() })
    await tx.run("UPDATE pdf_document SET status = 'done', pages = $2, parts = $3 WHERE note_id = $1", [id, converted.pages, JSON.stringify(converted.parts)])
  })
}

export function failPdfNote(store: Store, id: string): Promise<void> {
  return store.transaction((tx) => tx.run("UPDATE pdf_document SET status = 'failed' WHERE note_id = $1", [id]))
}

export function readPdfDocument(store: Store, id: string): Promise<PdfDocument | undefined> {
  return store.transaction(async (tx) => {
    const row = await tx.first('SELECT status, file_name, pages, parts FROM pdf_document WHERE note_id = $1', [id])
    if (!row) return undefined
    const parts = typeof row.parts === 'string' ? (JSON.parse(row.parts) as Part[]) : []
    return { status: row.status as PdfStatus, fileName: String(row.file_name), pages: row.pages === null ? undefined : Number(row.pages), parts }
  })
}

// A conversion runs inside the store process, so one that was converting when the store stopped
// never finishes. It is failed when the store starts again, so no note says Converting… for ever.
export function failInterruptedPdfs(store: Store): Promise<void> {
  return store.transaction((tx) => tx.run("UPDATE pdf_document SET status = 'failed' WHERE status = 'converting'"))
}
