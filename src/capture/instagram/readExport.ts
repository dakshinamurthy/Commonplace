import { type Unzipped, unzipSync } from 'fflate'

// The two files an import reads (ADR 0009); everything else in the export is never decompressed.
export type ExportFiles = { ok: true; saved: unknown; collections?: unknown } | { ok: false; message: string }

export const MAX_FILE_BYTES = 50 * 1024 * 1024
const MAX_ENTRY_BYTES = 20 * 1024 * 1024
const SAVED = 'saved_posts.json'
const COLLECTIONS = 'saved_collections.json'

export function notAnExport(name: string): string {
  return `This isn't an Instagram export. ${name} has no ${SAVED}.`
}

const TOO_LARGE = 'This file is too large. An Instagram export of saved items is at most 50 MB.'
const ENTRY_TOO_LARGE = `${SAVED} in this file is too large to read (limit 20 MB).`

// Reads Instagram's "Saved, JSON" export in the browser: a bare saved_posts.json, or a .zip from
// which only saved_posts.json and saved_collections.json are unpacked (SC-001, SC-003).
export async function readExport(file: File): Promise<ExportFiles> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, message: TOO_LARGE }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isZip(bytes)) return jsonExport(file.name, new TextDecoder().decode(bytes))
  const unzipped = unzipWanted(bytes)
  if (unzipped === 'too-large') return { ok: false, message: ENTRY_TOO_LARGE }
  if (!unzipped) return { ok: false, message: notAnExport(file.name) }
  const saved = entry(unzipped, SAVED)
  if (!saved) return { ok: false, message: notAnExport(file.name) }
  const collections = entry(unzipped, COLLECTIONS)
  return { ok: true, saved: parsedJson(saved), ...(collections && { collections: parsedJson(collections) }) }
}

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
}

function jsonExport(name: string, text: string): ExportFiles {
  const saved = parsedJson(text)
  return saved === undefined ? { ok: false, message: notAnExport(name) } : { ok: true, saved }
}

// Undefined for text that isn't JSON; the caller turns that into "isn't an export".
function parsedJson(input: Uint8Array | string): unknown {
  try {
    return JSON.parse(typeof input === 'string' ? input : new TextDecoder().decode(input))
  } catch {
    return undefined
  }
}

function isWanted(name: string): boolean {
  return name === SAVED || name === COLLECTIONS || name.endsWith(`/${SAVED}`) || name.endsWith(`/${COLLECTIONS}`)
}

// The zip's wanted entries, 'too-large' when one claims more than 20 MB unpacked, or undefined
// when the file isn't a zip fflate can read. The sync unzip inflates each entry into a buffer of
// exactly its declared size, so an entry that lies about its size can't grow past the cap (SC-001).
function unzipWanted(bytes: Uint8Array): Unzipped | 'too-large' | undefined {
  let tooLarge = false
  const filter = (file: { name: string; originalSize: number }) => {
    if (!isWanted(file.name)) return false
    if (file.originalSize <= MAX_ENTRY_BYTES) return true
    tooLarge = true
    return false
  }
  try {
    const files = unzipSync(bytes, { filter })
    return tooLarge ? 'too-large' : files
  } catch {
    return undefined
  }
}

function entry(files: Unzipped, name: string): Uint8Array | undefined {
  const key = Object.keys(files).find((path) => path === name || path.endsWith(`/${name}`))
  return key === undefined ? undefined : files[key]
}
