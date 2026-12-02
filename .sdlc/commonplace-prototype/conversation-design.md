## grill — round 1 (foundations)

Questions and recommended answers as presented; user answer (verbatim): "Accept all"

- D-1 App shape: browser-only SPA, no backend.
- D-2 Stack: TypeScript + React + Vite.
- D-3 Storage: IndexedDB via `idb` (notes, drafts, image blobs); quota-exceeded keeps draft in memory + R-005 message.
- D-4 OCR: Tesseract.js, English, Web Worker, language data bundled (no CDN fetch).
- D-5 Search: MiniSearch in-memory index, rebuilt on load.
- D-6 Related/repeated: stop-word-filtered word-set overlap + shared tags; suggest at ≥3 shared words or ≥1 tag; repeated idea at overlap ≥0.6 (settles Q-7).
- D-7 Graph: Cytoscape.js.
- D-8 Export: JSZip, one .md per note, front matter, [[wiki links]], attachments/ (settles Q-8).
- D-9 Tests: Vitest (unit) + Playwright (E2E).

## grill — round 2 (data, rules, security)

User answer (verbatim): "Accept all"

- D-10 Data model: stores drafts, notes, links; UUID ids; backlinks derived from links.
- D-11 Rules syntax: table Verdict|When|Reason; AND-joined `field op value` (=, !=, >=, <=, has) over Signals; reason placeholders; final `always` row required; no OR/nesting.
- D-12 Runtime load: fetch /rules/viewing-rules.md with cache: no-store per classification; custom file in memory per tab; invalid → row-numbered error, no verdict.
- D-13 Standalone demo: single-file HTML build with embedded default rules and bundled OCR data.
- D-14 Untrusted content: plain-text rendering, http/https-only links with noopener noreferrer, strict CSP (no inline script, no external network).
- D-15 Classifier: pure TS module rules/ with parse() and classify(); no React/storage.
- D-16 Folder watch (P1): File System Access API, 5 s polling while tab open; hidden where unsupported.
- D-17 Export filenames: sanitized title, -2/-3 on clashes; wiki links use final names.
