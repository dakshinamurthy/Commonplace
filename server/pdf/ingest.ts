import { createWriteStream } from 'node:fs'
import { mkdtemp, open, rm } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Store } from '../store/database.ts'
import { RequestError } from '../store/requestError.ts'
import type { Docling } from './docling.ts'
import { failPdfNote, finishPdfNote, type Started, startPdfNote } from './pdfStore.ts'

// POST /api/store/pdfs: the PDF's own bytes as the body (application/pdf), its name in
// x-file-name and, from folder watch, its path in x-folder-path. The bytes go to a temporary file,
// never into memory whole, since there is no size limit (the user's choice). The answer comes
// as soon as the note exists; Docling converts in the background and the file is then removed.

const PDF_MAGIC = '%PDF-'
// One conversion at a time: each Docling run loads its models (about 1 GB), and a folder Sync can
// bring many PDFs at once. The rest wait, still showing Converting….
let conversions: Promise<void> = Promise.resolve()
const NOT_A_PDF = 'This file is not a PDF.'

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name]
  if (typeof value !== 'string' || value === '') return undefined
  try {
    return decodeURIComponent(value)
  } catch {
    throw new RequestError(400, 'The file name is not valid.')
  }
}

// The bytes decide, as for screenshots (D-18): the name and type are only what the sender said.
async function startsAsPdf(path: string): Promise<boolean> {
  const file = await open(path)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(PDF_MAGIC.length), 0, PDF_MAGIC.length, 0)
    return buffer.subarray(0, bytesRead).toString('latin1') === PDF_MAGIC
  } finally {
    await file.close()
  }
}

export async function receivePdf(store: Store, request: IncomingMessage, docling: Docling): Promise<Started> {
  const fileName = header(request, 'x-file-name') ?? 'Untitled.pdf'
  const folderPath = header(request, 'x-folder-path')
  const folder = await mkdtemp(join(tmpdir(), 'commonplace-pdf-'))
  const path = join(folder, 'document.pdf')
  try {
    await pipeline(request, createWriteStream(path))
    if (!(await startsAsPdf(path))) throw new RequestError(400, NOT_A_PDF)
    const started = await startPdfNote(store, fileName, folderPath)
    const id = started.noteId
    if (!id) await removeFolder(folder)
    else conversions = conversions.then(() => convert(store, id, path, docling)).then(() => removeFolder(folder))
    return started
  } catch (failure) {
    await removeFolder(folder)
    throw failure
  }
}

// Never rejects, so one failure cannot stop the conversions queued after it.
function removeFolder(folder: string): Promise<void> {
  return rm(folder, { recursive: true, force: true }).catch((failure: unknown) => console.error('Could not remove a temporary PDF:', failure))
}

// Never rejects: a failed conversion is logged and the note says so.
async function convert(store: Store, id: string, path: string, docling: Docling): Promise<void> {
  try {
    await finishPdfNote(store, id, await docling(path))
  } catch (failure) {
    console.error('PDF conversion failed:', failure)
    await failPdfNote(store, id).catch((stored: unknown) => console.error('Could not mark the PDF failed:', stored))
  }
}
