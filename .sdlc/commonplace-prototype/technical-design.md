# Commonplace Prototype — Technical Design

> Written for the engineer who will build it, readable in 15–20 minutes (see `templates/doc-standard.md` in BoB). Spec: [`feature-spec.md`](./feature-spec.md).

| Field | Value |
|:------|:------|
| **Author / Reviewers** | BoB design phase with the user (grill rounds 1–2) / user |
| **Issue** | None |
| **Status** | In review |
| **Feature flag** | None (standalone prototype) |

## TL;DR

- **What:** a browser-only TypeScript + React app: upload a screenshot, OCR it locally, review it into a note, then search, link, graph and export notes as Markdown. A **Worth watching?** panel classifies findings you type in against an editable Markdown rules file.
- **MVP boundary:** screenshot → draft → kept note → found by search → exported in a `.zip`; and findings → verdict from the rules, with a readable error when the rules are invalid.
- **Shaping decisions:** no backend, everything in IndexedDB (D-1, D-3); the classifier is a pure module with a small rule language and no OR (D-11, D-15); untrusted text is never rendered as HTML (D-14).
- **Deferred:** everything in the spec's §5 out-of-scope list, plus P2 sponsorship (R-200). Folder watch (R-100) is P1: built only if time allows.
- **Blocking open questions:** none. D-18 to D-26 were added while writing and are confirmed at design approval.

## MVP Scope

| In the MVP | Deferred (not in MVP) — kept for future reference |
|------------|-----------------------|
| Image upload, OCR, URL detection (R-001, R-002) | Web capture: browser save action, visit capture, page fetch |
| Review inbox, Keep/Discard, editable notes (R-003, R-004) | Video capture and upload; transcript-backed review |
| IndexedDB storage, storage-full handling (R-005) | Findings filled automatically from transcripts, frames, references |
| Search, related notes, repeated-idea hint (R-006, R-007, R-009) | Chat and backlog imports (ChatGPT, Claude, Instagram, YouTube/Takeout) |
| Links, backlinks, graph (R-008) | Account integrations, MCP enrichment, unattended capture |
| Markdown `.zip` export (R-010) | Cross-device sync, accounts, sharing |
| Worth watching? panel, rules engine, runtime rules, errors, standalone demo (R-011–R-016) | Non-English OCR; mobile browsers |
| *P1 if time:* folder watch (R-100), matched-row display (R-101) | *P2:* sponsorship context (R-200) |

New dependencies, all required by an MVP requirement: `idb` (R-005), `tesseract.js` (R-002), `minisearch` (R-006), `cytoscape` (R-008), `jszip` (R-010), and `vite-plugin-singlefile` for the demo build (R-016). No analytics, services or network calls.

## Decision Log

| # | Decision | Chosen | Rejected alternative | Why |
|---|----------|--------|----------------------|-----|
| D-1 | App shape | Browser-only single-page app, static files, no backend | Node/Express backend | Spec: no data leaves the browser (R-005); a server adds hosting and auth with no MVP need |
| D-2 | Stack | TypeScript + React 18 + Vite | Svelte; plain JS | Best-supported tooling and testing; Vite also builds the single-file demo (R-016) |
| D-3 | Storage | IndexedDB via `idb`, stores `drafts`, `notes`, `links`, `attachments` (image blobs) | localStorage | localStorage is ~5 MB and string-only; images need blobs (R-005) |
| D-4 | OCR | `tesseract.js`, English, in a Web Worker; language data bundled under `public/ocr/` | Cloud OCR; CDN-loaded data | Keeps screenshots local; worker keeps the UI responsive (R-002) |
| D-5 | Search | `minisearch` index over title, text, tags, URLs; rebuilt on load, updated on save | Linear `includes()` scan | Case-insensitive, ranked, fast at thousands of notes (R-006) |
| D-6 | Related and repeated | Stop-word-filtered word sets per note; suggest when ≥3 shared words or ≥1 shared tag, with the reason; repeated idea when Jaccard overlap ≥0.6 | Embeddings | No AI in the MVP; reasons are explainable (R-007, R-009; settles Q-7) |
| D-7 | Graph | `cytoscape` with a force layout; click a node to open the note | Hand-drawn SVG; d3 | Mature, handles clicks and layout (R-008) |
| D-8 | Export | `jszip`: one `.md` per note with front matter, standard relative links `[Title](file.md)`, `attachments/`; front matter and body escaped per security M-3 | Folder download; `[[wiki links]]` | One file to save; standard links open in any Markdown viewer; the app is standalone, not tied to one tool (R-010; settles Q-8) |
| D-9 | Tests | Vitest for units; Playwright for E2E | Jest; Cypress | Native to Vite; Playwright covers the acceptance cases |
| D-10 | Data model | Stores below; UUID ids; backlinks derived from `links`, never stored | Backlinks stored on notes | One source of truth; removing a link removes both views (R-008) |
| D-11 | Rules syntax | Table `Verdict \| When \| Reason`; `When` is `AND`-joined `field op value` (`=`, `!=`, `>=`, `<=`, `has`) over fields in a **Signals** section; `{placeholders}` in reasons; last row `always` required | Full expression language with OR and nesting | Readable by non-programmers; OR is written as another row (R-012; settles Q-1) |
| D-12 | Loading rules | Fetch `/rules/viewing-rules.md` with `cache: 'no-store'` on every classification; a loaded custom file lives in memory for that tab | Parse once at build | Edits apply without a rebuild (R-014) |
| D-13 | Standalone demo | Second Vite build (`build:demo`) → one HTML file with the default rules embedded as text and a hash-based CSP (script hashes only, no `'wasm-unsafe-eval'`); no OCR in the demo: upload is disabled with "Upload needs the served app" | Separate demo app; OCR in the demo | Same code, no server needed; `file://` can't load the OCR data under the CSP, and R-016 needs only classification (security E-1) |
| D-14 | Untrusted content | Note text, OCR text and rule reasons rendered as text, never HTML; links only for `http:`/`https:` with `target="_blank" rel="noopener noreferrer"`; strict CSP | Markdown-to-HTML rendering | Closes XSS paths in SC-002 and SC-003 (R-002) |
| D-15 | Classifier placement | Pure module `src/rules/` exporting `parseRules(md)` and `classify(rules, findings)`; no React or storage | Logic inside components | Most important logic, easiest to unit test; keeps the trace short |
| D-16 | Folder watch (P1) | File System Access API; poll the chosen folder every 5 s while the tab is open; hidden where unsupported | Background sync | Only option without native access (R-100) |
| D-17 | Export filenames | `safeFilename()` per security M-4 (strip path and reserved characters, reserved names, ≤100 chars, "Untitled" when empty); case-insensitive `-2`, `-3` on clashes; links use the final names | Note ids as filenames | Readable, safe on every OS, and links resolve (R-010) |
| D-18 | Upload validation | Accept `image/png`, `image/jpeg`, `image/webp` by checking the file's magic bytes, ≤10 MB; reject anything else with the R-001 message before storing | Trusting the `type` field | The browser's type field is just the extension; magic bytes are reliable (R-001, SC-002) |
| D-19 | Screens and navigation | Three tabs: **Inbox** (drafts), **Notes** (search + list + note view with related, backlinks and Worth watching?), **Graph**; hash routes `#/inbox`, `#/notes/:id`, `#/graph` | Multi-page app | Static hosting and the single-file demo both work with hash routes (R-003, R-016) |
| D-20 | Claim support | Reviewer sets each claim's status; shown as a separate list under the verdict; the rules decide only the verdict | Rules also judge claims | Keeps watch value and claim support apart (R-013; settles Q-4) |
| D-21 | Rules safety limits | Rules files over 256 KB or 200 rows are rejected with a readable error; parsing is a single pass with no regex backtracking | No limits | A malicious file can't hang the tab (SC-003, R-015) |
| D-22 | Error vs last-good rules | On an invalid file, show the error and no verdict; never fall back to the previous rules silently | Fall back to last valid rules | Required by R-015 |
| D-23 | Storage-full handling | Catch `QuotaExceededError`, keep the draft in React state, show the R-005 message with an Export button | Drop the draft | No data loss (R-005, RK-2) |
| D-24 | Data notice and deletion | A one-line "Data lives only in this browser — export regularly" notice, and **Delete all data** in settings with a confirm step | No notice | Addresses SC-001 and RK-2 |
| D-25 | Dependency hygiene | Exact versions pinned in `package.json`, lockfile committed, `npm audit` in CI | Ranges | Supply-chain risk (SC-004) |
| D-26 | Matched row (P1) | When built, the panel shows "Matched rule row N" under the reason | Not shown | Explains verdicts (R-101, RK-3, RK-5) |

**Open questions:** none block building.

## How It Works

Everything runs in one browser tab. Uploading an image stores it as a draft and sends it to the OCR worker; the review screen turns a draft into a note. Notes feed the search index and the related-note scorer; links between notes feed backlinks and the graph. The Worth watching? panel reads the rules file fresh each time, parses it, and classifies the findings the reviewer typed.

```mermaid
flowchart LR
    U[User] --> UI[React screens: Inbox, Notes, Graph]
    UI --> CAP[capture/ — new]
    CAP --> OCR[ocr/ worker — new]
    UI --> NOTES[notes/ — new]
    NOTES --> DB[(IndexedDB — new)]
    CAP --> DB
    NOTES --> IDX[search/ + related/ — new]
    UI --> RULES[rules/ parse + classify — new]
    RULES --> RF[/rules/viewing-rules.md/]
    NOTES --> EXP[export/ — new]
```

*Caption: the whole system is new; arrows are the only allowed dependencies.*

```mermaid
sequenceDiagram
    participant User
    participant Inbox as Inbox screen
    participant Capture as capture/
    participant OCR as ocr/ worker
    participant DB as IndexedDB
    participant Notes as notes/
    User->>Inbox: Upload screenshot
    Inbox->>Capture: addImage(file)
    Capture->>Capture: check magic bytes, ≤10 MB
    Capture->>DB: save draft + image blob
    Capture->>OCR: recognise(image)
    OCR-->>Capture: text (or empty)
    Capture->>DB: update draft (text, URLs, status)
    User->>Inbox: Edit and Keep
    Inbox->>Notes: keepDraft(draft, edits)
    Notes->>DB: save note, delete draft
    Notes-->>Inbox: note id (now searchable)
```

*Caption: the primary flow, upload to kept note.*

## Changes by Layer

There's no existing code; paths below are new.

### Data model

```mermaid
erDiagram
    NOTE ||--o{ LINK : "from"
    NOTE ||--o{ LINK : "to"
    NOTE ||--o{ ATTACHMENT : has
    DRAFT ||--|| ATTACHMENT : has
    NOTE {
        uuid id PK
        string title "required, ≤200 chars"
        string text "edited OCR text"
        string_array tags "lowercase, ≤20"
        string_array urls "http/https only"
        datetime capturedAt "from the draft"
        datetime updatedAt
        json findings "Worth watching? input, optional"
    }
    DRAFT {
        uuid id PK
        uuid attachmentId FK
        string ocrText "empty when none found"
        string_array urls
        string ocrStatus "pending, done, failed"
        datetime capturedAt
    }
    LINK {
        uuid fromId FK
        uuid toId FK
        string reason "e.g. Shared tag: ai-coding"
        datetime createdAt
    }
    ATTACHMENT {
        uuid id PK
        blob data "original image"
        string mime "png, jpeg, webp"
    }
```

*Caption: four IndexedDB stores; `LINK` is keyed by `[fromId, toId]` with an index on `toId` for backlinks.*

**Findings** (stored on the note, input to the classifier): `goal`, `reviewed` (`metadata` | `transcript` | `footage`), `segment` (`start`, `end` as `mm:ss`), `reference` (`url`, `supports`), `addedValue` (`low` | `high`), `offGoal` (bool), and `claims[]` (`text`, `timestamp`, `status`: `supported` | `contradicted` | `unverified`).

Migration: none (greenfield).

### Rules file contract

`public/rules/viewing-rules.md` has a **Signals** section listing allowed fields and a decision table. First matching row wins:

```markdown
| Verdict | When | Reason |
|---|---|---|
| Not enough evidence | reviewed = metadata | Only metadata was reviewed for "{goal}". |
| Go to the source | reference has url AND addedValue = low | {reference.url} answers this; the video adds little. |
| Skim | segment has start AND offGoal = true | Watch {segment.start}–{segment.end} for "{goal}". |
| Watch | addedValue = high | Useful throughout for "{goal}". |
| Skip | always | Little here for "{goal}". |
```

`parseRules` returns `{ ok: true, rules }` or `{ ok: false, error: { row, message } }`. Errors name the row and the expected values (R-015).

### Frontend

| Module | Owns | Notes |
|--------|------|-------|
| `src/capture/` | Validating uploads, creating drafts, running OCR, URL detection | URL regex limited to `https?://` |
| `src/ocr/` | The Tesseract worker | Loads bundled data from `public/ocr/` |
| `src/notes/` | Notes, links, backlinks, settings, delete-all | All IndexedDB access goes through here |
| `src/search/` | MiniSearch index | Rebuilt on load |
| `src/related/` | Word-set scoring, related suggestions, repeated-idea check | Pure functions |
| `src/rules/` | `parseRules`, `classify` | Pure; no React or storage |
| `src/export/` | Building the `.zip` | Escapes front matter values |
| `src/ui/` | Screens and components | Loading, empty ("No notes yet — upload a screenshot") and error states on every screen |

## Architecture Changes

Creates `docs/architecture.md` (first feature) with the modules above. Allowed dependencies: `ui → capture, notes, search, related, rules, export`; `capture → ocr, notes`; `notes, search, related, export → notes types only`; `rules → nothing`. Data store: IndexedDB, written only by `notes/` and `capture/`.

| ADR | Decision | From Decision Log | Supersedes |
|-----|----------|-------------------|------------|
| 0001 | Browser-only app, no backend | D-1 | — |
| 0002 | TypeScript + React + Vite | D-2 | — |
| 0003 | IndexedDB as the only data store | D-3, D-10 | — |
| 0004 | Local OCR with bundled language data | D-4 | — |
| 0005 | Viewing rules as a runtime Markdown decision table | D-11, D-12, D-22 | — |
| 0006 | Untrusted content rendered as text; strict CSP | D-14 | — |

## Security, Reliability, Performance (MVP only)

| Area | What the MVP does |
|------|-------------------|
| **Auth & input** | No accounts (single user, local). Uploads: magic-byte type check, ≤10 MB (D-18). All text rendered as text; links `http(s)` only (D-14). Rules files ≤256 KB / 200 rows (D-21). CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; style-src 'self'`; hosting sends `frame-ancestors 'none'` (security M-2). |
| **Failure behaviour** | OCR fails or finds nothing → draft with "No text found" (R-002). Storage full → draft kept in memory with the R-005 message (D-23). Invalid rules → error, no verdict (D-22). Graph library fails → list view still works. |
| **Limits** | 10 MB and ≤25 megapixels per image; OCR 60 s timeout, ≤20 pending; 256 KB / 200 rows per rules file; note text ≤100,000 chars; title ≤200 chars; tags ≤20 per note, ≤50 chars each; findings caps per security M-12 (security E-2). |
| **Logging** | `console.error` for caught failures only; no telemetry. |

## Testing Approach

| Seam | Type | What it proves |
|------|------|----------------|
| `rules/parseRules`, `rules/classify` | Vitest unit | Every verdict, first-match order, each error message (R-012, R-013, R-015) |
| `related/` scoring | Vitest unit | Suggestion thresholds and reasons; repeated-idea threshold (R-007, R-009) |
| `capture/` validation and URL detection | Vitest unit | Type and size rejection; only http/https links (R-001, R-002) |
| `export/` | Vitest unit | Filenames, clashes, relative links, front matter and body escaping (R-010) |
| Upload → keep → search → export | Playwright E2E | The core acceptance case end to end |
| Edit rules file → classify again | Playwright E2E | Runtime reload and invalid-rule error (R-014, R-015) |
| Single-file demo | Playwright E2E on `file://` | Embedded rules classify; upload shows "Upload needs the served app" (R-016) |

## Rollout

Static build (`npm run build`) served locally or from any static host; `npm run build:demo` produces the single HTML file. No flag: the prototype is the whole app.

## Source Control

| Field | Value |
|:------|:------|
| **Branch** | `feature/commonplace-prototype` |
| **Base** | `main` |

### Repositories Touched

| Repository | Why | Pre-Implement Action | Created At |
|------------|-----|----------------------|------------|
| Commonplace (`~/Commonplace`) | The whole app: frontend, rules, tests | pending | pending — set by orchestrator |

### Stacks in Scope

| Stack | Role | Language / framework | Why |
|-------|------|----------------------|-----|
| frontend | frontend | TypeScript / React (Vite), tests Vitest + Playwright | All code runs in the browser |

No backend stack (D-1).

## Requirement → Decision Coverage

| Requirement | Decisions |
|-------------|-----------|
| R-001 Upload | D-3, D-18 |
| R-002 OCR + URLs | D-4, D-14 |
| R-003 Review, Keep/Discard | D-10, D-19 |
| R-004 Edit notes | D-3, D-10 |
| R-005 Local storage, full storage | D-1, D-3, D-23, D-24 |
| R-006 Search | D-5 |
| R-007 Related notes | D-6 |
| R-008 Links, backlinks, graph | D-7, D-10 |
| R-009 Repeated idea | D-6 |
| R-010 Export | D-8, D-17 |
| R-011 Findings entry | D-10 (findings), D-19 |
| R-012 Classify | D-11, D-15 |
| R-013 Watch value vs claims | D-20 |
| R-014 Runtime rules | D-12 |
| R-015 Readable errors | D-21, D-22 |
| R-016 Standalone demo | D-13, D-19 |
| R-100 Folder watch (P1) | D-16 |
| R-101 Matched row (P1) | D-26 |
| R-200 Sponsorship (P2) | Deferred |
