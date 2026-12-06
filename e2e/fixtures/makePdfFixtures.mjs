// Makes the PDFs the PDF tests read (pdf-ingest spike): `survey.pdf`, a real PDF with numbered
// headings and a table that runs onto a second page, and `scanned.pdf`, the same kind of page as a
// picture only, with no text layer, as a scanner makes it; and `structure.pdf`, with bulleted and
// numbered lists and a captioned figure under numbered headings (spec OQ-9, T-008). Run once with
// `node e2e/fixtures/makePdfFixtures.mjs`; the PDFs are committed, so tests never run this.
import { writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const rows = (count) =>
  Array.from({ length: count }, (_, i) => `<tr><td>Species ${i + 1}</td><td>${(i * 7) % 50}</td><td>${(i * 11) % 60}</td><td>${(i * 3) % 30}</td></tr>`).join('')

const SURVEY = `<!DOCTYPE html><html><head><title>Field survey 2025</title><style>
body{font-family:Helvetica,Arial,sans-serif;font-size:12pt;margin:2cm}
table{border-collapse:collapse}th,td{border:1px solid #000;padding:4px 8px}
</style></head><body>
<h1>Field survey 2025: wetland birds</h1>
<h2>1 Introduction</h2>
<p>This survey records breeding birds across three wetland sites between March and June 2025.</p>
<h2>2 Methods</h2>
<h3>2.1 Sites</h3>
<p>Sites were chosen for open water, reed bed and wet meadow. Each site was walked on a fixed transect.</p>
<h3>2.2 Sampling</h3>
<p>Counts were made in the first three hours after dawn, once a fortnight.</p>
<h2>3 Results</h2>
<p>Table 1 gives breeding territories by site.</p>
<table><thead><tr><th>Species</th><th>North Marsh</th><th>Reed Lake</th><th>Long Meadow</th></tr></thead>
<tbody><tr><td>Lapwing</td><td>0</td><td>3</td><td>28</td></tr>${rows(45)}</tbody></table>
<h2>4 Discussion</h2>
<p>Lapwing were concentrated at Long Meadow, where the water table stayed high into May.</p>
</body></html>`

// A small drawn map, so the caption belongs to a real figure rather than to plain text.
const MAP = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="#dfe"/><polyline points="20,140 100,90 180,110 300,30" fill="none" stroke="#000" stroke-width="3"/></svg>`

const STRUCTURE = `<!DOCTYPE html><html><head><title>Transect field guide</title><style>
body{font-family:Helvetica,Arial,sans-serif;font-size:12pt;margin:2cm}figcaption{font-style:italic}
</style></head><body>
<h1>Transect field guide</h1>
<h2>1 Equipment</h2>
<p>Bring the following on every walk.</p>
<ul><li>Binoculars with 8x magnification</li><li>Waterproof notebook and pencil</li><li>Tally counter for flocks</li></ul>
<h2>2 Site map</h2>
<p>The transect follows the old drainage ditch.</p>
<figure><img src="data:image/svg+xml;base64,${Buffer.from(MAP).toString('base64')}" alt=""><figcaption>Figure 1: Transect at Long Meadow</figcaption></figure>
<h2>3 Notes</h2>
<p>Record each sighting in this order.</p>
<ol><li>Write the time and the species</li><li>Count the birds seen or heard</li><li>Mark the place on the map</li></ol>
</body></html>`

const browser = await chromium.launch()
const page = await browser.newPage()
const folder = new URL('.', import.meta.url).pathname

await page.setContent(SURVEY)
await page.pdf({ path: `${folder}survey.pdf`, format: 'A4' })

// The marker after %%EOF lets the stand-in Docling replay this PDF's own recording; PDF readers
// ignore a comment there (checked with real Docling, M-003).
await page.setContent(STRUCTURE)
const structure = await page.pdf({ format: 'A4' })
writeFileSync(`${folder}structure.pdf`, Buffer.concat([structure, Buffer.from('\n%STRUCTURE_FIXTURE\n')]))

// A screenshot of the first page, put into a PDF as an image: the words are pixels, not text.
await page.setViewportSize({ width: 794, height: 1123 })
const picture = (await page.screenshot()).toString('base64')
await page.setContent(`<html><body style="margin:0"><img src="data:image/png;base64,${picture}" style="width:100%"></body></html>`)
await page.pdf({ path: `${folder}scanned.pdf`, format: 'A4', printBackground: true })

await browser.close()
