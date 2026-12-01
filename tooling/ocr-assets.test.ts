import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { OCR_FILES, verifyOcrAssets } from '../scripts/copy-ocr-assets.mjs'

const OCR_DIR = join(process.cwd(), 'public', 'ocr')
const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')

// TC-SEC-009: the WebAssembly and language data in public/ocr/ are exactly the files that were
// reviewed (F-9, M-9). The script copies from the pinned packages and checks SHA256SUMS.
describe('TC-SEC-009 OCR assets', () => {
  beforeAll(() => {
    execFileSync('node', ['scripts/copy-ocr-assets.mjs'], { cwd: process.cwd() })
  })

  it('has every file public/ocr/ should hold, and each matches SHA256SUMS', () => {
    const lines = readFileSync(join(OCR_DIR, 'SHA256SUMS'), 'utf8').trim().split('\n')
    const listed = Object.fromEntries(lines.map((line) => line.split(/\s{2}/).reverse()))

    expect(Object.keys(listed).sort()).toEqual(OCR_FILES.map(([, name]) => name).sort())
    for (const [name, hash] of Object.entries(listed)) expect(sha256(join(OCR_DIR, name))).toBe(hash)
    expect(verifyOcrAssets({ outDir: OCR_DIR })).toEqual([])
  })

  it('leaves nothing in public/ocr/ that SHA256SUMS does not cover', () => {
    const present = readdirSync(OCR_DIR).filter((name) => name !== 'SHA256SUMS')

    expect(present.sort()).toEqual(OCR_FILES.map(([, name]) => name).sort())
  })
})

describe('verifyOcrAssets', () => {
  const folders: string[] = []
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
  })

  function copyOfOcrDir(): string {
    const folder = mkdtempSync(join(tmpdir(), 'ocr-assets-'))
    folders.push(folder)
    for (const name of readdirSync(OCR_DIR)) copyFileSync(join(OCR_DIR, name), join(folder, name))
    return folder
  }

  it('reports a file whose bytes changed', () => {
    const folder = copyOfOcrDir()
    writeFileSync(join(folder, 'worker.min.js'), 'postMessage("tampered")')

    expect(verifyOcrAssets({ outDir: folder })).toEqual(['worker.min.js does not match SHA256SUMS'])
  })

  it('reports a file that is missing, and a SHA256SUMS that is missing', () => {
    const folder = copyOfOcrDir()
    rmSync(join(folder, 'eng.traineddata.gz'))
    expect(verifyOcrAssets({ outDir: folder })).toEqual(['eng.traineddata.gz is missing'])

    rmSync(join(folder, 'SHA256SUMS'))
    expect(verifyOcrAssets({ outDir: folder })).toEqual([`${join(folder, 'SHA256SUMS')} is missing`])
  })

  it('makes the script exit with an error when a copied file does not match', () => {
    const folder = copyOfOcrDir()
    writeFileSync(join(folder, 'SHA256SUMS'), `${'0'.repeat(64)}  worker.min.js\n`)

    expect(verifyOcrAssets({ outDir: folder })).toContain('worker.min.js does not match SHA256SUMS')
    expect(verifyOcrAssets({ outDir: folder })).toContain('eng.traineddata.gz is not listed in SHA256SUMS')
  })
})
