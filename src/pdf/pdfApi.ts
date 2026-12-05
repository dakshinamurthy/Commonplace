import { idPath, store, type PdfStatus } from '../notes'

// The store's PDF routes (server/pdf). A PDF is sent as its own bytes, not JSON: there is no size
// limit (the user's choice), and base64 inside JSON would make a large one a third larger again.

export type Part = { headings: string[]; text: string }
export type PdfDocument = { status: PdfStatus; fileName: string; pages?: number; parts: Part[] }
// `sent` lists the parts Claude was given; `parts` the ones it cited, always among them. When no
// part matches the question nothing is sent (technical-design.md D-7).
export type Answer = { kind: 'answered'; answer: string; parts: number[]; sent: number[] } | { kind: 'no-match' }
export type PdfUpload = { ok: true; noteId: string | undefined } | { ok: false; message: string }

const NOT_A_PDF = 'This file is not a PDF.'
const COULD_NOT_SEND = 'Could not store this PDF. Please try again.'

// The file's own first bytes decide, never its name or type (as for screenshots, D-18).
export async function isPdf(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  return String.fromCharCode(...head) === '%PDF-'
}

// `noteId` is missing when folder watch had already read this path.
export async function uploadPdf(file: File, folderPath?: string): Promise<PdfUpload> {
  if (!(await isPdf(file))) return { ok: false, message: NOT_A_PDF }
  const headers: Record<string, string> = { 'content-type': 'application/pdf', 'x-file-name': encodeURIComponent(file.name) }
  if (folderPath) headers['x-folder-path'] = encodeURIComponent(folderPath)
  const response = await fetch('/api/store/pdfs', { method: 'POST', headers, body: file })
  if (!response.ok) return { ok: false, message: response.status === 400 ? NOT_A_PDF : COULD_NOT_SEND }
  return { ok: true, noteId: ((await response.json()) as { noteId?: string }).noteId }
}

export async function getPdfDocument(noteId: string): Promise<PdfDocument | undefined> {
  return (await store<PdfDocument | null>('GET', `/notes${idPath(noteId)}/pdf`)) ?? undefined
}

export function askAboutPdf(noteId: string, question: string): Promise<Answer> {
  return store<Answer>('POST', `/notes${idPath(noteId)}/ask`, { question })
}
