import { getDb } from '../notes/db'
import type { Pipeline } from './pipeline'

// A document the user gave a recipe once (D5), such as their resume. It stays in this browser and
// is offered again to any recipe that asks for a document of the same name.
export interface SavedDocument {
  key: string // the input's name, lower-cased: "resume"
  fileName: string
  data: string // a data: URL, sent to the local helper only when a run starts
  savedAt: string
}

// What Claude Code's Read tool can open, so a step can read the document.
export const DOCUMENT_TYPES = ['application/pdf', 'text/plain', 'text/markdown']

const keyOf = (inputName: string) => inputName.trim().toLowerCase()

export async function findDocument(inputName: string): Promise<SavedDocument | undefined> {
  return (await getDb()).get('documents', keyOf(inputName))
}

export async function saveDocument(inputName: string, file: File): Promise<SavedDocument> {
  // Browsers often give .md files no type; the helper accepts only known types, so name it.
  const typed = file.type ? file : new File([file], file.name, { type: 'text/markdown' })
  const document = { key: keyOf(inputName), fileName: file.name, data: await readAsDataUrl(typed), savedAt: new Date().toISOString() }
  await (await getDb()).put('documents', document)
  return document
}

// The documents a run of this pipeline needs, by input name; a missing one is simply left out and
// the step says what it still needs.
export async function documentsFor(pipeline: Pipeline): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  for (const input of pipeline.inputs.filter((i) => i.kind === 'file')) {
    const saved = await findDocument(input.name)
    if (saved) files[input.name] = saved.data
  }
  return files
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
