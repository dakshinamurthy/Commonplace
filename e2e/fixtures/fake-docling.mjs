#!/usr/bin/env node
// Stands in for the project's Python running server/pdf/convert.py (COMMONPLACE_PYTHON), so tests
// need no Docling. Called as `fake-docling.mjs convert.py <file.pdf>`, like the real one.
// - a PDF with no font is a scan, so it prints {"noText": true}, as convert.py does;
// - any other PDF prints what real Docling printed for survey.pdf (survey.docling.json);
// - a PDF containing FAKE_DOCLING_FAIL exits non-zero, so tests can see a failed conversion;
// - a file with no %%EOF is cut short or junk, which real Docling cannot read, so it exits non-zero;
// - FAKE_DOCLING_STDERR writes part text and the temp path to stderr, then fails, so tests can see
//   that neither reaches the store's log (security F-8);
// - FAKE_DOCLING_SLEEP never finishes on its own, for the timeout and the store stopping (F-7).
// FAKE_DOCLING_PID_FILE, when set, gets this process's id, so a test can check it was killed.
// It waits a little first, so tests can see the note while it is converting.
import { readFileSync, writeFileSync } from 'node:fs'

const pdf = readFileSync(process.argv[3]).toString('latin1')
if (process.env.FAKE_DOCLING_PID_FILE) writeFileSync(process.env.FAKE_DOCLING_PID_FILE, String(process.pid))
if (pdf.includes('FAKE_DOCLING_SLEEP')) setInterval(() => {}, 60_000)
else setTimeout(convert, 1500)

function convert() {
  if (pdf.includes('FAKE_DOCLING_STDERR')) {
    process.stderr.write(`SECRET-PART-TEXT in ${process.argv[3]}\n`)
    process.exit(1)
  }
  if (pdf.includes('FAKE_DOCLING_FAIL') || !pdf.includes('%%EOF')) process.exit(1)
  if (!pdf.includes('/Font')) return process.stdout.write(JSON.stringify({ noText: true }))
  process.stdout.write(readFileSync(new URL('./survey.docling.json', import.meta.url), 'utf8'))
}
