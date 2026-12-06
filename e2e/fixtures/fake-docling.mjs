#!/usr/bin/env node
// Stands in for the project's Python running server/pdf/convert.py (COMMONPLACE_PYTHON), so tests
// need no Docling. Called as `fake-docling.mjs convert.py <file.pdf>`, like the real one.
// - a PDF with no font is a scan, so it prints {"noText": true}, as convert.py does;
// - a PDF containing STRUCTURE_FIXTURE prints what real Docling printed for structure.pdf
//   (structure.docling.json), and one containing INJECTED_FIXTURE prints survey.docling.json with
//   hostile markup in its title, a heading and a cell (survey.injected.docling.json; T-008);
// - any other PDF prints what real Docling printed for survey.pdf (survey.docling.json);
// - a PDF containing FAKE_DOCLING_FAIL exits non-zero, so tests can see a failed conversion;
// - a file with no %%EOF is cut short or junk, which real Docling cannot read, so it exits non-zero;
// - FAKE_DOCLING_STDERR writes part text and the temp path to stderr, then fails, so tests can see
//   that neither reaches the store's log (security F-8);
// - FAKE_DOCLING_SLEEP never finishes on its own, for the timeout and the store stopping (F-7).
// A sleeping one writes its process id to docling.pid beside its temp folder, so a test can check it
// was killed (the store passes the child no other environment, security F-4).
// It waits a little first, so tests can see the note while it is converting.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const pdf = readFileSync(process.argv[3]).toString('latin1')
if (pdf.includes('FAKE_DOCLING_SLEEP')) sleep()
else setTimeout(convert, 1500)

function sleep() {
  writeFileSync(join(dirname(dirname(process.argv[3])), 'docling.pid'), String(process.pid))
  setInterval(() => {}, 60_000)
}

function convert() {
  if (pdf.includes('FAKE_DOCLING_STDERR')) {
    process.stderr.write(`SECRET-PART-TEXT in ${process.argv[3]}\n`)
    process.exit(1)
  }
  if (pdf.includes('FAKE_DOCLING_FAIL') || !pdf.includes('%%EOF')) process.exit(1)
  if (!pdf.includes('/Font')) return process.stdout.write(JSON.stringify({ noText: true }))
  process.stdout.write(readFileSync(new URL(`./${recording()}`, import.meta.url), 'utf8'))
}

function recording() {
  if (pdf.includes('STRUCTURE_FIXTURE')) return 'structure.docling.json'
  if (pdf.includes('INJECTED_FIXTURE')) return 'survey.injected.docling.json'
  return 'survey.docling.json'
}
