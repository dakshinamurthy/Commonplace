import { createWriteStream } from 'node:fs'
import { open } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Store } from '../store/database.ts'
import { RequestError } from '../store/requestError.ts'
import { type Docling, doclingIsSetUp } from './docling.ts'
import { failPdfNote, finishPdfNote, type Started, startPdfNote } from './pdfStore.ts'
import { makeTempFolder, removeTempFolder } from './tempFolders.ts'

// POST /api/store/pdfs: the PDF's own bytes as the body (application/pdf), its name in
// x-file-name and, from folder watch, its path in x-folder-path. The bytes go to a temporary file,
// never into memory whole, since there is no size limit (the user's choice). The answer comes
// as soon as the note exists; Docling converts in the background and the file is then removed.

const PDF_MAGIC = '%PDF-'
const NOT_A_PDF = 'This file is not a PDF.'
// No size limit is the user's choice, so the queue is what is bounded (D-21, security F-9).
const MAX_WAITING = 50
const QUEUE_FULL = 'Too many PDFs are waiting to convert. Try again when some have finished.'
const NOT_SET_UP = 'PDF conversion is not set up. Run npm run pdf:setup.'

export type ReceivePdf = (store: Store, request: IncomingMessage) => Promise<Started>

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

// One conversion at a time: each Docling run loads its models (about 1 GB), and a folder Sync can
// bring many PDFs at once. The rest wait, still showing Converting….
export function pdfReceiver(docling: Docling): ReceivePdf {
  let conversions: Promise<void> = Promise.resolve()
  let waiting = 0
  return async (store, request) => {
    // Refused before the bytes are read, so no note, folder path or temp file is made, and a later
    // Sync still sends a PDF whose folder path was never recorded (D-21, F-12).
    if (!doclingIsSetUp()) throw new RequestError(503, NOT_SET_UP)
    if (waiting >= MAX_WAITING) throw new RequestError(503, QUEUE_FULL)
    const received = await receivePdf(store, request)
    if (!received.id) return received.started
    waiting += 1
    const { id, folder } = received
    conversions = conversions
      .then(() => convert(store, id, join(folder, 'document.pdf'), docling))
      .then(() => removeTempFolder(folder))
      .then(() => void (waiting -= 1))
    return received.started
  }
}

type Received = { started: Started; id?: undefined } | { started: Started; id: string; folder: string }

async function receivePdf(store: Store, request: IncomingMessage): Promise<Received> {
  const fileName = header(request, 'x-file-name') ?? 'Untitled.pdf'
  const folderPath = header(request, 'x-folder-path')
  const folder = await makeTempFolder()
  const path = join(folder, 'document.pdf')
  try {
    await pipeline(request, createWriteStream(path))
    if (!(await startsAsPdf(path))) throw new RequestError(400, NOT_A_PDF)
    const started = await startPdfNote(store, fileName, folderPath)
    if (started.noteId) return { started, id: started.noteId, folder }
    await removeTempFolder(folder)
    return { started }
  } catch (failure) {
    await removeTempFolder(folder)
    throw failure
  }
}

// Never rejects: a failed conversion is logged and the note says so. The log has Docling's exit
// code or signal only (security F-8), never its stderr, the file name or the temp path.
async function convert(store: Store, id: string, path: string, docling: Docling): Promise<void> {
  try {
    await finishPdfNote(store, id, await docling(path))
  } catch (failure) {
    console.error('PDF conversion failed:', failure instanceof Error ? failure.message : 'unknown reason')
    await failPdfNote(store, id).catch((stored: unknown) => console.error('Could not mark the PDF failed:', stored))
  }
}
