import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// TC-043 (design D-12): `pdf` reaches `notes` only through its index, the project's module rule.
const pdfFolder = join(process.cwd(), 'src/pdf')
const notesFileImport = /from\s+['"]\.\.\/notes\/[^'"]+['"]/

describe('pdf module boundary', () => {
  it('imports notes through ../notes, never ../notes/<file>', () => {
    const sources = readdirSync(pdfFolder).filter((name) => /\.tsx?$/.test(name))
    const offenders = sources.filter((name) => notesFileImport.test(readFileSync(join(pdfFolder, name), 'utf8')))
    expect(offenders).toEqual([])
  })
})
