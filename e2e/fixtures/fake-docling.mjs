#!/usr/bin/env node
// Stands in for the project's Python running server/pdf/convert.py (COMMONPLACE_PYTHON), so tests
// need no Docling. Called as `fake-docling.mjs convert.py <file.pdf>`, like the real one.
// - a PDF with no font is a scan, so it prints {"noText": true}, as convert.py does;
// - any other PDF prints what real Docling printed for survey.pdf (survey.docling.json);
// - a PDF containing FAKE_DOCLING_FAIL exits non-zero, so tests can see a failed conversion.
// It waits a little first, so tests can see the note while it is converting.
import { readFileSync } from 'node:fs'

const pdf = readFileSync(process.argv[3]).toString('latin1')
setTimeout(() => {
  if (pdf.includes('FAKE_DOCLING_FAIL')) process.exit(1)
  if (!pdf.includes('/Font')) return process.stdout.write(JSON.stringify({ noText: true }))
  process.stdout.write(readFileSync(new URL('./survey.docling.json', import.meta.url), 'utf8'))
}, 1500)
