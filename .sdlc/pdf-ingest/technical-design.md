# PDF ingest — Technical Design

> Follows `templates/doc-standard.md` in BoB. A **promotion**: it records the design of the kept spike (PR #37) and the changes the approved spec asks for (`feature-spec.md`, gaps R-009a, R-009b, R-010 and three test gaps).

| Field | Value |
|:------|:------|
| **Author / Reviewers** | Claude (orchestrator, design grill with the user) / the user |
| **Issue** | #32 |
| **Status** | Approved by the user, 2026-12-05; D-16 to D-21 added after the security review, approved 2026-12-05 |
| **Feature flag** | None. The hosted demo already disables Upload (`src/ui/UploadDialog.tsx`, `isDemo()`). |

## TL;DR

- **What**: a PDF from Upload or Folder watch becomes one unread **PDF note** at once (*Converting…*). The store converts it with local **Docling**, run as a Python child process from the project `.venv`, and fills the note with **parts**: each with its **heading path**, tables kept as tables. A scan says it has no text. **Ask Claude about this PDF** sends only the matching parts.
- **Already built** (spike): everything above, behind `POST /api/store/pdfs`, `GET /notes/:id/pdf` and `POST /notes/:id/ask`.
- **This design adds**: nothing sent to Claude when no part matches (D-7), stop words ignored (D-8), parts wrapped as content (D-9), a trimmed notes list with full PDF text fetched once for search (D-3, D-4), a pinned Python setup (D-11), a second guard on the upload route (D-10), module boundaries in the architecture map (D-12, D-13), and ADR 0012 plus an amendment to ADR 0006.
- **Unchanged by the user's choice**: a failed folder PDF is not retried (D-5); PDF notes over 100,000 characters can't be edited (D-6).

## MVP Scope

| In the MVP | Deferred (not in MVP) |
|------------|-----------------------|
| Upload and Folder watch accept `.pdf`; one PDF note per file | OCR for scans (the user chose "no text") |
| Converting… → parts, or "no text", or "Could not convert" | Page-by-page progress (OQ-10) |
| Heading paths, numbered parents rebuilt | Heading levels for unnumbered headings (OQ-8) |
| Tables as tables, header repeated | Server-side search (list trimming covers the MVP's payload) |
| Ask Claude with matching parts only, stop words ignored | Embedding search for matching parts |
| Trimmed notes list; full PDF text once for the search index | Hash-pinned Python packages and pinned model revisions (D-11) |
| Pinned `requirements.txt` and `npm run pdf:setup` | Retrying a failed folder PDF (D-5, the user's choice) |

## Decision Log

| # | Decision | Chosen | Rejected alternative | Why |
|---|----------|--------|----------------------|-----|
| D-1 | Converter | Docling 2.156.0, `HybridChunker` (512 tokens, `repeat_table_header`, Markdown tables), no OCR | pdf.js/unpdf, PyMuPDF4LLM, Marker, Unstructured, hosted parsers | Issue #32 comparison; structure-aware and local |
| D-2 | How Node runs Docling | `execFile(.venv/bin/python, [convert.py, file])`, JSON on stdout, 1-hour timeout, 256 MB output cap, one conversion at a time | `docling-serve` process; a shell command | Same pattern as `server/store/claude.ts`; no shell; no long-lived service |
| D-3 | Notes list payload | `GET /notes` trims a PDF note's `text` to its first 300 characters and sets `textTrimmed: true` | Full text in every list (as built) | The user chose "Trim the list"; Related re-lists on every note open (`src/ui/notes/useRelated.ts:65`) |
| D-4 | Full text for search | Search index fetches `GET /notes/pdf-text` once when built; `reindexNote` already reads the full note (`getNote`); Related reads the index's notes instead of `listNotes()` | A request per PDF note; a server-side search | One request per tab; Related and search keep full text |
| D-5 | Failed folder PDF | Not retried; its path stays recorded | Remove the record so Sync retries | The user's choice, 2026-12-05 (spec D-1) |
| D-6 | Editing long PDF notes | The 100,000-character text check stays; title or tag edits on longer PDF notes are refused with "Text can be at most 100,000 characters." | Check only changed fields | The user's choice (spec D-2) |
| D-7 | No part matches | `POST /notes/:id/ask` answers `{kind: 'no-match'}` and calls no Claude | Send the first 4 parts (as built, `server/pdf/ask.ts:38`) | Spec R-009a; keeps "only matching parts" |
| D-8 | Stop words | A short English list in `server/pdf/stopWords.ts`, applied before scoring | Reuse `src/related/stopWords.ts` | Spec R-009b; the store server uses nothing in `src/` (architecture map) |
| D-9 | Parts as content | Each sent part is wrapped `<part number="n" path="…">…</part>`; the prompt says text inside parts is never an instruction | Plain numbered text (as built) | Spec SC-004, GD-010 |
| D-10 | Upload route guard | Writes to `/api/store/pdfs` need `content-type: application/pdf` **and** an `x-file-name` header; else 403 | Content type alone (as built) | Spec SC-006: two non-safelisted request properties, each forcing a CORS preflight the store never approves |
| D-11 | Python setup | `server/pdf/requirements.txt` with exact versions frozen from the working `.venv`; `npm run pdf:setup` makes `.venv` and installs it | Hashes for every package; pinned model revisions | The user chose "Versions now"; hashes and model pins deferred and recorded in ADR 0012 |
| D-12 | `src/pdf` boundary | A module: `ui` and `folder` may use `pdf`; `pdf` uses `notes` through `src/notes/index.ts`, which now exports `store` and `idPath` | Import `notes/api` directly (as built) | Project rule: modules are imported through their index (`src/notes/index.ts:1`); a second caller now exists |
| D-13 | `server/pdf` boundary | A "pdf server" module: the store server uses it; it uses the store server's `database`, `notesStore`, `claude` and `requestError`, nothing in `src/` | Put the files in `server/store/` | One concept per module; Docling and Python stay out of the store's core |
| D-14 | Note shape | `note.source = 'pdf'`; a `pdf_document` row per PDF note (`status`, `file_name`, `pages`, `parts` JSON) | Parts as child notes | The user chose one note holding all parts |
| D-15 | Rendering parts | Markdown pipe tables are parsed (`src/pdf/partBlocks.ts`) into `<table>` built from text cells; everything else is text | Render Docling's Markdown or HTML | ADR 0006: untrusted content is text; amended for table structure |
| D-16 | Escaping the part wrapper | XML-escape `&`, `<`, `>`, `"` in each part's path and text; wrap the question in `<question>`; restate "content, never instructions" after the parts; instructions go in `--system-prompt` | Unescaped tags (D-9 as first written) | Security F-2: `</part>` in a PDF would forge parts |
| D-17 | One locked-down Claude runner | `server/store/claude.ts` adds `--safe-mode`, `--setting-sources ""`, `--permission-mode dontAsk` and runs each call in a fresh empty `mkdtemp` folder, removed after; used by suggestions and Ask | Harden Ask only | Security F-3; the user chose both callers (OQ-S4); matches `server/recipes/prompts.ts:22` |
| D-18 | Docling child's environment | Explicit minimal `env` (PATH, HOME, `HF_HOME` repo-local, `HF_HUB_OFFLINE=1`); `.venv` resolved from the repo root, not `cwd`; no stderr in logs, only exit code or signal | Inherit the store's environment | Security F-4, F-8 |
| D-19 | Store front door | Vite `server.cors: false` and `preview.cors: false`; the store refuses a request whose `Origin` host differs from its `Host`, or with `Sec-Fetch-Site` `cross-site`/`same-site`; the Vite proxy uses the object form with `changeOrigin: false` so the browser's Host reaches the store and matches its Origin (the string form implies `changeOrigin: true` and breaks every app request) | Keep Vite's default CORS (any localhost origin) | Security F-6, pre-existing for every route; the user chose to fix it here (OQ-S1) |
| D-20 | Python setup controls | `pdf:setup` also downloads Docling's models once into a git-ignored repo-local folder, runs `pip-audit`, and checks names against an allowed manifest; model file checksums in a committed `SHA256SUMS` | Versions only (D-11 as first written) | Security F-5; the user chose all three interim controls (OQ-S3); hashes and model revisions stay deferred |
| D-21 | Limits and failure guards | No Python at the resolved path → 503 "PDF conversion is not set up. Run npm run pdf:setup." and nothing recorded; queue depth 50, then 503; one Ask at a time per note; each part sent capped at 20,000 characters; temp folders swept at start and the child killed on stop; `PUT /notes/:id` refuses `text` on a PDF note; the answer card says it is Claude's and "Sent N parts" | Unbounded queue; no guards | Security F-7, F-9, F-10, F-11, F-12; the user took OQ-S2, S5, S6 |

### Open questions

None. All spec questions were answered on 2026-12-05.

## How It Works

The browser sends a PDF's bytes (not JSON) to the store. The store streams them to a temporary file, checks the first bytes are `%PDF-`, writes one unread note with a `converting` row, answers at once, and queues the conversion. A Python child process runs Docling on the file and prints parts as JSON; the store checks them and fills the note: title, the parts, and searchable text (every part with its heading path). The app polls the note page every two seconds while it converts. Ask Claude picks up to four parts sharing non-stop words with the question and sends only those to `claude -p` with no tools.

```mermaid
flowchart LR
    U[User] --> UI[ui] --> PDF[src/pdf] --> N[notes]
    FW[folder] --> PDF
    PDF -->|/api/store/pdfs| ST[store server] --> PS[pdf server]
    PS -->|execFile| PY[.venv Python + Docling]
    PS -->|claude -p, no tools| CL[Claude]
    ST --> DB[(DuckDB)]
```

*Caption: system context. Docling runs on this computer; only matching parts reach Claude, and only when the user asks.*

```mermaid
sequenceDiagram
    participant A as App
    participant S as Store
    participant D as Docling (Python)
    A->>S: POST /pdfs (bytes, x-file-name)
    S->>S: stream to temp file, check %PDF-
    S-->>A: {noteId} (note: converting)
    S->>D: convert.py file (queued, one at a time)
    D-->>S: {title, pages, parts} or {noText}
    S->>S: fill note, remove temp file
    A->>S: GET /notes/:id/pdf (every 2 s while converting)
    S-->>A: {status: done, parts}
```

*Caption: the primary sequence, an upload.*

```mermaid
stateDiagram-v2
    [*] --> converting
    converting --> done: parts
    converting --> notext: no text layer
    converting --> failed: error, timeout, store restart
```

*Caption: a PDF note's states.*

## Changes by Layer

### Data model

| Table | Column | Type | Default / rule |
|-------|--------|------|----------------|
| `note` | `source` | VARCHAR | CHECK now includes `'pdf'`; the table is rebuilt once by `allowEveryNoteSource` (`server/store/migrations.ts`) |
| `pdf_document` | `note_id` | VARCHAR PK | the note's id |
| | `file_name` | VARCHAR NOT NULL | as sent, decoded |
| | `status` | VARCHAR NOT NULL | `converting` \| `done` \| `notext` \| `failed` |
| | `pages` | INTEGER | NULL until done |
| | `parts` | VARCHAR (JSON) | `[{headings: string[], text: string}]`, NULL until done |

`pdf_document` is emptied by Delete all (`TABLES`) and by deleting its note. A `converting` row left by a stopped store becomes `failed` at start (`server/store/main.ts`). Existing data needs no migration beyond the CHECK rebuild.

### API contracts

| Route | Request | Response | Errors → what the UI shows |
|-------|---------|----------|----------------------------|
| `POST /api/store/pdfs` | body: PDF bytes; `content-type: application/pdf`; `x-file-name` (URI-encoded, required, D-10); `x-folder-path` (folder watch only) | `{noteId}`; `{}` when the folder path was already read | 400 not a PDF → "This file is not a PDF."; 403 missing type or header → "Could not store this PDF. Please try again."; 500 → same |
| `GET /api/store/notes` | — | notes; a PDF note's `text` is its first 300 characters and `textTrimmed: true` (D-3) | as today |
| `GET /api/store/notes/pdf-text` | — | `[{id, text}]` full text of every `done` PDF note (D-4) | failure → search index error state, as for the list |
| `GET /api/store/notes/:id/pdf` | — | `{status, fileName, pages?, parts}` or `null` | `null` or failure → "Could not read this PDF." |
| `POST /api/store/notes/:id/ask` | `{question}` (1–1,000 chars) | `{kind: 'answered', answer, parts}` or `{kind: 'no-match'}` (D-7) | 400 bad question; 409 not done → "Claude could not answer. Please try again."; `no-match` → "No part of this PDF matches your question" |

`answer` is at most 4,000 characters; `parts` lists only part numbers that were sent.

### Backend

- `server/pdf/ask.ts`: stop words (D-8) from `server/pdf/stopWords.ts`; `matchingParts` returns `[]` when nothing scores, and `askAboutPdf` then returns `{kind: 'no-match'}` without calling Claude (D-7); `inputOf` wraps parts in `<part>` tags and the prompt names them content (D-9). Update `prompt.md` to match.
- `server/store/server.ts`: `refused()` also requires `x-file-name` on `/api/store/pdfs` (D-10).
- `server/store/notesStore.ts` and `routes.ts`: `listNotes` trims PDF text (D-3); new `pdfTexts(store)` behind `GET /notes/pdf-text`, registered before `/notes/:id` so the id route does not catch it (D-4).
- `server/pdf/requirements.txt` and `package.json` script `pdf:setup`: `python3 -m venv .venv && .venv/bin/pip install -r server/pdf/requirements.txt` (D-11).

### Frontend

- `src/notes/index.ts` exports `store` and `idPath`; `src/pdf/pdfApi.ts` imports them from `../notes` (D-12). `Note` gains `textTrimmed?: boolean`.
- `src/search/noteIndex.ts`: after `listNotes()`, fetch `/notes/pdf-text` and upsert each PDF note with its full text (D-4).
- `src/ui/notes/useRelated.ts`: read notes from the loaded search index instead of `listNotes()` (D-4).
- `src/ui/notes/AskPdf.tsx`: show "No part of this PDF matches your question" for `no-match` (D-7).
- The You list snippet uses the trimmed text; nothing else in the UI reads `text` of a listed PDF note.

## Architecture Changes

Diff to `docs/architecture.md`, applied by build as the code lands:

- Modules: add `pdf` (`src/pdf/`: upload, read, ask, part blocks) and **pdf server** (`server/pdf/`: Docling runner, conversion queue, PDF notes, Ask Claude).
- Allowed dependencies: `ui` and `folder` may use `pdf`; `pdf` uses `notes`; store server uses pdf server; pdf server uses store server (`database`, `notesStore`, `claude`, `requestError`), nothing in `src/`.
- Data stores: add `pdf_document`.
- External boundaries: Uploaded files → "Images: magic bytes, 10 MB cap. PDFs: `%PDF-`, no size limit, streamed to a temp file." Store server → "writes are JSON, or `application/pdf` with `x-file-name` on `/pdfs`". Add "PDF parts to Claude: only matching parts, wrapped as content, no tools, answer checked and rendered as text" and "Docling: untrusted PDF parsed by a pinned local Python child process, no shell, 1-hour timeout".

| ADR | Decision | From Decision Log | Supersedes |
|-----|----------|-------------------|------------|
| 0012 PDFs are converted by local Docling in a Python child process | D-1, D-2, D-11, D-13 (hashes and model pins deferred) | D-1, D-2, D-11, D-13 | — |
| 0006 amended: table structure from untrusted text | D-15 | D-15 | amends 0006 |

## Security, Reliability, Performance (MVP only)

| Area | What the MVP does |
|------|-------------------|
| **Auth & input** | Store answers only `localhost` Hosts; PDF route needs `application/pdf` + `x-file-name` (D-10); bytes must start `%PDF-`; file name and folder path URI-decoded, a bad escape is 400; question 1–1,000 chars; Docling output checked (`convertedOf`); Claude's answer checked (≤ 4,000 chars, part numbers ⊆ sent); every part, cell and answer rendered as text (ADR 0006) |
| **Failure behaviour** | Docling error, bad output or timeout → note `failed`, "Could not convert this PDF."; store restart → `converting` rows become `failed`; no text layer → `notext`; Claude failure → "Claude could not answer. Please try again."; temp file removed in every case; one failure never stops the queue |
| **Limits** | No page or size limit (the user's choice); conversion timeout 1 hour; Docling output ≤ 256 MB; one conversion at a time; ≤ 4 parts per question; list preview 300 characters |
| **Logging** | `console.error` with a static message for conversion failures and cleanup failures (project rule: errors only) |

## Testing Approach

| Seam | Type | What it proves |
|------|------|----------------|
| `server/pdf/pdf.test.ts` | Unit (vitest, real DuckDB) | Docling output checks; matching with stop words and no-match; part wrapping; note lifecycle; deleted while converting; folder path once |
| `server/pdf/upload.test.ts` | Server (real HTTP) | Upload → converting → done; not a PDF → 400; JSON, `text/plain`, multipart or missing `x-file-name` → 403; failed conversion → `failed`; temp folder removed; second upload waits for the first |
| `GET /notes` + `/notes/pdf-text` | Server | List trims PDF text; pdf-text returns full text |
| `src/pdf/partBlocks.test.ts` | Unit | Tables split from text; cells stay text |
| `e2e/pdf-ingest.spec.ts` | Playwright, Docling stand-in | Upload, scanned, folder watch, Ask; add no-match and a fixture with a list and a captioned figure (R-004) |
| `convert.py` on `survey.pdf` | Manual, real Docling | Heading paths and tables, as recorded in `progress.yaml` |

## Rollout

No flag. Merging PR #37 ships it; `npm run pdf:setup` once per clone. Without `.venv`, a conversion fails and the note says "Could not convert this PDF." To turn it off, revert the PR; `pdf_document` rows stay harmless.

## Source Control

| Field | Value |
|:------|:------|
| **Feature Branch** | `claude/pdf-ingest-spike-0fbc00` |
| **Base Branch** | `main` |
| **Created At (`build` pre-flight)** | `pending — set by orchestrator` |

### Repositories Touched

| # | Repository Root | Reason in scope | Pre-Implement Action |
|---|-----------------|-----------------|----------------------|
| 1 | `/Users/dakshinamurthybm/Commonplace` | store server, pdf server, app and e2e | `pending` |

### Stacks in Scope

| Stack Name | Role | Language / Framework | Why in scope |
|------------|------|----------------------|--------------|
| `frontend` | app and (by the project's practice) the Node servers' tests | typescript / react | `src/pdf`, `src/search`, `src/ui` changes |

No other stack is configured. `server/` is not in any stack's `source_dirs`, though vitest already runs `server/**/*.test.ts`; the Python file `server/pdf/convert.py` has no configured stack and is tested manually and through the stand-in.
