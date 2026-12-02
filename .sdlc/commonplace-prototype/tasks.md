# Commonplace Prototype - Task Breakdown

> Follows `templates/doc-standard.md` in BoB. Inputs: [feature-spec.md](feature-spec.md), [technical-design.md](technical-design.md), [security-review.md](security-review.md), [user-flows.md](user-flows.md), [test-plan.md](test-plan.md), `docs/architecture.md`. Every test case in the plan is assigned to exactly one task.

## TL;DR

- **17 tasks:** 15 for the P0 MVP, then 2 optional P1 tasks (T-016, T-017) placed last. T-001 sets up the project and CI; **T-002 is the tracer bullet** (upload → draft → Keep → note survives reload, through `ui`, `capture`, `notes` and IndexedDB).
- **Critical path (6 tasks):** T-001 → T-002 → T-004 → T-011 → T-012 → T-013 (scaffold → capture → edit → classify → runtime rules → demo).
- **Riskiest:** T-003 (OCR worker with local assets, timeouts, races: F-5, F-8, F-9, F-10), T-010 (export escaping and filenames: F-3, F-4), T-012 (hostile rules files: F-6), T-013 (hash CSP for the demo: F-1).
- **Each task names its modules** from `docs/architecture.md`; dependencies must stay within the allowed list (`ui → capture, notes, search, related, rules, export`; `capture → ocr, notes`; `search, related, export → notes`; `notes, ocr, rules → nothing`).
- **User to check:** the breakdown's granularity and blockers (Step 7 approval), and the plan-level choices listed under Open Questions.

## Summary

| Metric | Value |
|--------|-------|
| **Total Tasks** | 17 (15 P0, 2 P1 optional) |
| **Complexity** | S: 8, M: 9 |
| **Starting frontier** | T-001 |
| **Prefactoring** | None: greenfield, no existing code (spec Q-6) |

---

## Dependency Graph

```mermaid
graph LR
    T001[T-001 scaffold + CI] --> T002[T-002 tracer: capture to note]
    T002 --> T003[T-003 OCR + URLs]
    T002 --> T004[T-004 edit note]
    T002 --> T005[T-005 storage full]
    T002 --> T007[T-007 related + links]
    T002 --> T014[T-014 delete all + routes]
    T003 --> T006[T-006 search]
    T007 --> T008[T-008 graph]
    T007 --> T009[T-009 repeated idea]
    T007 --> T010[T-010 export]
    T004 --> T011[T-011 classify]
    T011 --> T012[T-012 runtime rules]
    T012 --> T013[T-013 demo]
```

*Caption: P0 blockers. T-015 (hostile-content sweep) waits for T-003, T-008, T-011; optional T-016 waits for T-011, T-017 for T-003.*

---

## Task List

| ID | Title | Blocked by | Cx | Modules | Status |
|----|-------|-----------|----|---------|--------|
| T-001 | Project scaffold, CI and empty app shell | None | M | ui (+ build, CI) | done |
| T-002 | Upload a screenshot and keep it as a note (tracer) | T-001 | M | ui, capture, notes | done |
| T-003 | OCR text and clickable URLs in the draft | T-002 | M | capture, ocr, notes, ui | done |
| T-004 | Edit a kept note within limits | T-002 | S | notes, ui | done |
| T-005 | Storage full keeps the draft | T-002 | S | notes, capture, ui | done |
| T-006 | Search notes | T-003 | S | search, ui | done |
| T-007 | Related-note suggestions become links and backlinks | T-002 | M | related, notes, ui | done |
| T-008 | Graph view opens notes | T-007 | S | ui | done |
| T-009 | Repeated idea points to the existing note | T-007 | S | related, ui | done |
| T-010 | Export notes as a Markdown zip | T-007 | M | export, ui | done |
| T-011 | Worth watching? classifies findings with the default rules | T-004 | M | rules, notes, ui | done |
| T-012 | Rules load at runtime; custom file; invalid-rules errors | T-011 | M | rules, ui | done |
| T-013 | Standalone single-file demo | T-012 | M | ui (+ build) | done |
| T-014 | Delete all data and safe note routes | T-002 | S | notes, ui | done |
| T-015 | Hostile content renders as text everywhere | T-003, T-008, T-011 | S | ui, notes | done |
| T-016 | *(P1, optional)* Show the matched rule row | T-011 | S | rules, ui | pending |
| T-017 | *(P1, optional)* Watch a folder while the tab is open | T-003 | M | capture, ui | pending |
| T-018 | Neutralise unsafe Markdown links in exported note text | T-010 | S | export | done |
| T-019 | "Use default rules" button on the custom-rules banner | T-012 | S | ui | done |

---

## Task Details

### T-001: Project scaffold, CI and empty app shell

| Field | Value |
|:------|:------|
| **Blocked by** | None (can start immediately) |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `ui`, build config, CI |
| **Test Cases** | TC-035, TC-014, E2E-014, TC-SEC-002, E2E-019 |
| **Requirements** | R-005 (notice); D-2, D-9, D-19, D-24, D-25; security M-2, M-14, M-15, M-16 |

**What it delivers:** a developer can clone, install and run the app; a user opening it sees the three empty tabs and the privacy notice; every push is checked by CI.

**Acceptance Criteria:**
- [x] Vite + React 18 + TypeScript app with hash routes `#/inbox`, `#/notes/:id`, `#/graph` and empty states ("No notes yet — upload a screenshot").
- [x] Vitest and Playwright installed; `playwright.config.ts` has a `preview` project (`webServer`: `npm run build && npx vite preview --port 4173`) used by CI (F-16, M-16).
- [x] ESLint with the readable-code limits: `max-lines-per-function` 40, `max-lines` 300, `max-depth` 3, `complexity` 10, `max-params` 4 (tests and generated files exempt); `no-console` allowing only `console.error` (M-14); TC-035 fixtures prove each rule fires.
- [x] Dependencies pinned to exact versions, lockfile committed, `.npmrc` with `save-exact=true` and `ignore-scripts=true`; each package name checked on the npm registry before first install.
- [x] GitHub Actions workflow `.github/workflows/ci.yml`: `npm ci`, lint, `tsc --noEmit`, Vitest, `npm audit --audit-level=high`, Playwright against `vite preview` of the production build. The project has no CI today.
- [x] Served-build CSP from the design plus M-2 (`object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; style-src 'self'`); `vite preview` sends `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (TC-SEC-002).
- [x] Insecure context shows "Open over HTTPS or localhost" (M-15; asserted later by TC-SEC-001 in T-013).
- [x] Notice: "Data lives only in this browser — anyone using this browser profile can read your notes. Export regularly."

**Likely files:** `package.json`, `.npmrc`, `vite.config.ts`, `index.html`, `eslint.config.js`, `playwright.config.ts`, `.github/workflows/ci.yml`, `src/ui/App.tsx`, `src/ui/routes.ts`, `e2e/empty-state.spec.ts`, `e2e/headers.spec.ts`.

**Files changed:**
- Config and tooling: `package.json` (new), `package-lock.json` (new), `.npmrc` (new), `.gitignore` (new), `tsconfig.json` (new), `vite.config.ts` (new), `eslint.config.js` (new), `playwright.config.ts` (new), `.github/workflows/ci.yml` (new)
- App: `index.html` (new), `src/ui/main.tsx` (new), `src/ui/App.tsx` (new), `src/ui/routes.ts` (new), `src/ui/app.css` (new)
- Tests: `src/ui/routes.test.ts` (new), `tooling/lint-rules.test.ts` (new, TC-035), `e2e/empty-state.spec.ts` (new, E2E-014 / TC-014), `e2e/headers.spec.ts` (new, E2E-019 / TC-SEC-002)

### T-002: Upload a screenshot and keep it as a note (tracer bullet)

| Field | Value |
|:------|:------|
| **Blocked by** | T-001 |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `ui`, `capture`, `notes` |
| **Test Cases** | TC-017, TC-018, TC-010, E2E-010, TC-007, E2E-007 |
| **Requirements** | R-001, R-003, R-005 |

**What it delivers:** the user uploads a PNG/JPEG/WebP, sees it as a draft beside an (empty for now) extraction, edits title/text/tags/URLs, and Keeps or Discards it; kept notes survive reload.

**Acceptance Criteria:**
- [x] `capture` validates by magic bytes (PNG, JPEG, WebP `RIFF....WEBP`), ≤10 MB, and header dimensions ≤25 MP **before** decode; otherwise "File must be a PNG, JPEG or WebP under 10 MB" / "Image is too large: max 25 megapixels"; nothing stored (D-18, M-5).
- [x] IndexedDB stores `drafts`, `notes`, `links`, `attachments` via `idb`; only `notes` and `capture` write (architecture map). UUIDs from `crypto.randomUUID()`.
- [x] `keepDraft` is one `readwrite` transaction over `drafts`, `notes`, `attachments` (M-10); Discard deletes draft and image together.
- [x] Note keeps the original image and `capturedAt`; title ≤200 chars, "Untitled" placeholder allowed.
- [x] All text rendered as text (no `dangerouslySetInnerHTML`, `innerHTML`).

**Likely files:** `src/capture/validateUpload.ts`, `src/capture/addImage.ts`, `src/notes/db.ts`, `src/notes/drafts.ts`, `src/notes/notes.ts`, `src/ui/inbox/*`, `src/ui/notes/NoteView.tsx`, `e2e/upload-rejected.spec.ts`, `e2e/discard.spec.ts`.

**Files changed:**
- Dependencies: `package.json` (modified: `idb` 8.0.4, dev `fake-indexeddb` 6.2.8), `package-lock.json` (modified)
- `capture`: `src/capture/validateUpload.ts` (new), `src/capture/imageHeader.ts` (new), `src/capture/addImage.ts` (new), `src/capture/index.ts` (new)
- `notes`: `src/notes/db.ts` (new), `src/notes/types.ts` (new), `src/notes/drafts.ts` (new), `src/notes/notes.ts` (new), `src/notes/noteFields.ts` (new), `src/notes/safeUrl.ts` (new), `src/notes/index.ts` (new)
- `ui`: `src/ui/App.tsx` (modified), `src/ui/app.css` (modified), `src/ui/messages.ts` (new), `src/ui/logFailure.ts` (new), `src/ui/useAttachmentUrl.ts` (new), `src/ui/inbox/Inbox.tsx` (new), `src/ui/inbox/DraftReview.tsx` (new), `src/ui/inbox/useDraftForm.ts` (new), `src/ui/inbox/useDrafts.ts` (new), `src/ui/notes/NoteView.tsx` (new)
- Tests: `src/capture/validateUpload.test.ts` (new, TC-017), `src/capture/addImage.test.ts` (new, TC-010 below the browser), `src/notes/drafts.test.ts` (new, TC-018), `src/notes/safeUrl.test.ts` (new), `e2e/upload-rejected.spec.ts` (new, E2E-010 / TC-010), `e2e/discard.spec.ts` (new, E2E-007 / TC-007), `e2e/keep-note.spec.ts` (new, tracer), `e2e/fixtures/images.ts` (new), `e2e/fixtures/upload.ts` (new)

### T-003: OCR text and clickable URLs in the draft

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `capture`, `ocr`, `notes` (`safeUrl.ts`), `ui` |
| **Test Cases** | TC-019, TC-020, TC-011, E2E-011, TC-039, TC-SEC-005, TC-SEC-008, E2E-020, TC-SEC-009, TC-SEC-010, TC-SEC-014 |
| **Requirements** | R-002, R-003 |

**What it delivers:** after upload the draft shows extracted English text and clickable http(s) links; an image with no text shows "No text found" and can still be kept.

**Acceptance Criteria:**
- [x] `tesseract.js` worker with local `workerPath`, `corePath`, `langPath`, `workerBlobURL: false`; drop `blob:` from `worker-src` if the build still works (M-8; dropped, build and OCR work). No CDN requests (TC-SEC-008).
- [x] Prebuild script copies pinned `tesseract.js-core` and `@tesseract.js-data/eng` into `public/ocr/`; `SHA256SUMS` committed and checked by a test (M-9).
- [x] One OCR job at a time, ≤20 pending, 60 s timeout → draft `failed` and worker recreated (M-5).
- [x] OCR results written through `updateDraftIfExists` with a generation token; Discard cancels the job (M-10).
- [x] URL detection is linear-time and `https?://` only; every `href` passes `safeHttpUrl` (`new URL`, http/https, no credentials, ≤2048 chars) with `target="_blank" rel="noopener noreferrer"` (M-7).
- [x] Caught errors log only `err.name` plus a static message (M-14).

**Likely files:** `src/ocr/worker.ts`, `src/capture/ocrQueue.ts`, `src/capture/detectUrls.ts`, `src/notes/safeUrl.ts`, `scripts/copy-ocr-assets.mjs`, `public/ocr/SHA256SUMS`, `e2e/ocr.spec.ts`.

**Files changed:**
- Config and tooling: `package.json` (modified: tesseract.js 7.0.0, tesseract.js-core 7.0.0, @tesseract.js-data/eng 1.0.0, `dev`/`build` copy the OCR assets), `package-lock.json` (modified), `.gitignore` (modified), `tsconfig.json` (modified), `eslint.config.js` (modified), `vite.config.ts` (modified: `blob:` dropped from `worker-src`), `scripts/copy-ocr-assets.mjs` (new), `scripts/copy-ocr-assets.d.mts` (new), `public/ocr/SHA256SUMS` (new; the other `public/ocr/` files are generated and ignored)
- ocr: `src/ocr/worker.ts` (new), `src/ocr/index.ts` (new)
- capture: `src/capture/addImage.ts` (modified), `src/capture/index.ts` (modified), `src/capture/ocrQueue.ts` (new), `src/capture/sharedQueue.ts` (new), `src/capture/detectUrls.ts` (new), `src/capture/discardDraft.ts` (new), `src/capture/failInterruptedOcr.ts` (new), `src/capture/logFailure.ts` (new)
- notes: `src/notes/drafts.ts` (modified: `updateDraftIfExists`), `src/notes/index.ts` (modified)
- ui: `src/ui/SafeLink.tsx` (new), `src/ui/notes/NoteView.tsx` (modified), `src/ui/inbox/DraftReview.tsx` (modified), `src/ui/inbox/Inbox.tsx` (modified), `src/ui/inbox/useDraftForm.ts` (modified), `src/ui/inbox/useUpload.ts` (new)
- Tests: `src/capture/detectUrls.test.ts` (new, TC-019), `src/capture/ocrQueue.test.ts` (new, TC-020, TC-SEC-005, TC-SEC-014), `src/capture/addImage.test.ts` (modified, TC-SEC-010), `src/ocr/worker.test.ts` (new, TC-SEC-008 code half), `src/notes/drafts.test.ts` (modified, TC-SEC-010), `src/notes/safeUrl.test.ts` (modified, TC-SEC-007 table), `tooling/ocr-assets.test.ts` (new, TC-SEC-009), `e2e/ocr.spec.ts` (new, E2E-001 steps 1-3, E2E-011 / TC-011, E2E-020 / TC-SEC-008, hostile text, Discard during OCR), `e2e/fixtures/textImage.ts` (new), `e2e/headers.spec.ts` (modified)

### T-004: Edit a kept note within limits

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `notes`, `ui` |
| **Test Cases** | TC-021, TC-002, E2E-002, TC-SEC-012 |
| **Requirements** | R-004, R-005 |

**What it delivers:** the user edits a note's title, text, tags and URLs, saves, and sees the change after reload; over-long input is refused with a field message.

**Acceptance Criteria:**
- [x] Caps enforced in `notes` on write (M-12): text ≤100,000; title ≤200; tags ≤20, each ≤50, lowercased; URLs ≤100 and pass `safeHttpUrl` — `updateNote` via `prepareNoteFields`. *(Findings caps moved to T-011 by the user, 2026-12-01: findings don't exist until T-011.)*
- [x] `updatedAt` set on save.

**Likely files:** `src/notes/validate.ts`, `src/notes/notes.ts`, `src/ui/notes/NoteEditor.tsx`, `e2e/edit-note.spec.ts`.

**Files changed:**
- `notes`: `src/notes/notes.ts` (modified: `updateNote`, `UpdateResult`), `src/notes/index.ts` (modified: exports)
- `ui`: `src/ui/notes/NoteView.tsx` (modified: Edit button, editing state), `src/ui/notes/NoteEditor.tsx` (new), `src/ui/notes/useNoteForm.ts` (new), `src/ui/TextField.tsx` (new, moved out of `DraftReview.tsx` for its second use), `src/ui/inbox/DraftReview.tsx` (modified: imports `TextField`)
- Tests: `src/notes/notes.test.ts` (new, TC-021, TC-SEC-012), `e2e/edit-note.spec.ts` (new, E2E-002 / TC-002, TC-SEC-012 at the screen)

### T-005: Storage full keeps the draft

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `notes`, `capture`, `ui` |
| **Test Cases** | TC-022, TC-012, E2E-012 |
| **Requirements** | R-005 |

**What it delivers:** when the browser is out of space, the user's draft stays on screen with "Browser storage is full — export and remove notes" and an Export button.

**Acceptance Criteria:**
- [x] `QuotaExceededError` caught in `notes`/`capture` and returned as a typed result; the draft is held in React state (D-23) — `orStorageFull` in `src/notes/errors.ts`, used by `keepDraft`, `saveDraft`, `updateNote`; `addImage` passes it on; the forms keep their values.
- [x] The Export button appears once T-010 has landed (T-010 wires it); until then the message alone is shown. Not a blocker. *(Confirmed by the user, 2026-12-01: no button until T-010.)*

**Likely files:** `src/notes/errors.ts`, `src/ui/inbox/StorageFull.tsx`, `e2e/storage-full.spec.ts`.

**Files changed:**
- `notes`: `src/notes/errors.ts` (new), `src/notes/drafts.ts` (modified: `saveDraft`, `keepDraft` return `storage-full`), `src/notes/notes.ts` (modified: `updateNote`), `src/notes/index.ts` (modified: exports)
- `capture`: `src/capture/addImage.ts` (modified: passes `storage-full` on)
- `ui`: `src/ui/StorageFull.tsx` (new, shared by Inbox and note editor), `src/ui/inbox/useDraftForm.ts`, `src/ui/inbox/DraftReview.tsx`, `src/ui/inbox/useUpload.ts`, `src/ui/inbox/Inbox.tsx`, `src/ui/notes/useNoteForm.ts`, `src/ui/notes/NoteEditor.tsx` (all modified)
- Tests: `src/notes/storageFull.test.ts` (new, TC-022), `src/capture/storageFull.test.ts` (new), `e2e/storage-full.spec.ts` (new, E2E-012 / TC-012)

### T-006: Search notes

| Field | Value |
|:------|:------|
| **Blocked by** | T-003 (E2E-001 needs OCR text) |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `search`, `ui` |
| **Test Cases** | TC-023, TC-001, E2E-001 |
| **Requirements** | R-006 (completes R-001–R-003 end to end) |

**What it delivers:** typing in the Notes search finds notes by title, text, tags or URLs, case-insensitively.

**Acceptance Criteria:**
- [x] `minisearch` index rebuilt on load and updated on save/delete (D-5); reads notes only through `notes` read functions. (`remove` is built and tested; the Delete action that calls it is T-014.)
- [x] Highlighting via React elements, not string replace; "No notes match" when empty.

**Likely files:** `src/search/index.ts`, `src/ui/notes/SearchBox.tsx`, `e2e/capture-to-search.spec.ts`.

**Files changed:**
- Config: `package.json` (modified: `minisearch` 7.2.0), `package-lock.json` (modified)
- search: `src/search/index.ts` (new), `src/search/noteIndex.ts` (new), `src/search/highlight.ts` (new)
- notes: `src/notes/notes.ts` (modified: `listNotes`), `src/notes/index.ts` (modified: export)
- ui: `src/ui/notes/Notes.tsx` (new), `src/ui/notes/SearchBox.tsx` (new), `src/ui/notes/NoteList.tsx` (new), `src/ui/notes/noteSearch.ts` (new), `src/ui/notes/useNoteSearch.ts` (new), `src/ui/App.tsx` (modified: Notes tab), `src/ui/app.css` (modified), `src/ui/inbox/useDraftForm.ts` (modified: index updated on Keep), `src/ui/notes/useNoteForm.ts` (modified: index updated on save)
- Tests: `src/search/search.test.ts` (new, TC-023), `src/notes/listNotes.test.ts` (new), `e2e/capture-to-search.spec.ts` (new, E2E-001 / TC-001 and TC-023 at the screen)

### T-007: Related-note suggestions become links and backlinks

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `related`, `notes`, `ui` |
| **Test Cases** | TC-024, TC-025, TC-003, E2E-003 |
| **Requirements** | R-007, R-008 |

**What it delivers:** a note suggests related notes with a reason; Add link creates a link, the target shows a backlink, and removing it clears both.

**Acceptance Criteria:**
- [x] Suggest when ≥3 shared non-stop words or ≥1 shared tag; reasons "Shared tag: <tag>" / "Shared words: …" (D-6); Dismiss hides it for the view.
- [x] `links` keyed `[fromId, toId]` with a `toId` index; backlinks derived, never stored (D-10).

**Likely files:** `src/related/score.ts`, `src/notes/links.ts`, `src/ui/notes/Related.tsx`, `src/ui/notes/Backlinks.tsx`, `e2e/links.spec.ts`.

**Files changed:**
- `related`: `src/related/index.ts` (new: `relatedFor`; one file instead of `score.ts`), `src/related/stopWords.ts` (new)
- `notes`: `src/notes/links.ts` (new: `addLink`, `removeLink`, `linksFrom`, `backlinksOf`), `src/notes/index.ts` (modified: exports)
- `ui`: `src/ui/notes/RelatedPanels.tsx` (new), `src/ui/notes/Related.tsx` (new), `src/ui/notes/Backlinks.tsx` (new), `src/ui/notes/useRelated.ts` (new), `src/ui/notes/NoteView.tsx` (modified: shows the panels), `src/ui/app.css` (modified)
- Tests: `src/related/related.test.ts` (new, TC-024), `src/notes/links.test.ts` (new, TC-025), `e2e/links.spec.ts` (new, E2E-003 / TC-003, plus reload, Dismiss, shared words, hostile title)

### T-008: Graph view opens notes

| Field | Value |
|:------|:------|
| **Blocked by** | T-007 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `ui` |
| **Test Cases** | TC-015, E2E-015, TC-040 |
| **Requirements** | R-008 |

**What it delivers:** the Graph tab shows notes as nodes and links as edges; clicking a node opens the note; if the graph fails, the list still works.

**Acceptance Criteria:**
- [x] `cytoscape` force layout; labels via `data(label)` only; no HTML-label or popper plugins; no selectors built from titles.
- [x] An accessible node list (buttons per note, "N notes, M links") beside the canvas, used by keyboard users and E2E-015.
- [x] Render failure caught; list view stays; static log message.

**Likely files:** `src/ui/graph/GraphView.tsx`, `e2e/graph.spec.ts`.

**Files changed:**
- Config: `package.json` (modified: `cytoscape` 3.35.0), `package-lock.json` (modified)
- App: `src/ui/graph/Graph.tsx` (new), `src/ui/graph/GraphCanvas.tsx` (new), `src/ui/graph/GraphList.tsx` (new), `src/ui/graph/useGraph.ts` (new), `src/ui/graph/graphModel.ts` (new), `src/ui/graph/drawGraph.ts` (new), `src/ui/graph/cytoscapeStyles.ts` (new), `src/ui/App.tsx` (modified), `src/ui/app.css` (modified)
- Tests: `src/ui/graph/graphModel.test.ts` (new, TC-015 / TC-025 read side), `src/ui/graph/drawGraph.test.ts` (new, TC-015 / TC-040 part), `e2e/graph.spec.ts` (new, E2E-015 / TC-015)

### T-009: Repeated idea points to the existing note

| Field | Value |
|:------|:------|
| **Blocked by** | T-007 (reuses `related` word sets) |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `related`, `ui` |
| **Test Cases** | TC-026, TC-006, E2E-006 |
| **Requirements** | R-009 |

**What it delivers:** while reviewing a draft that repeats a kept note, the user sees "You may already have this: <title>" linking to it.

**Acceptance Criteria:**
- [x] Jaccard overlap ≥0.6 on stop-word-filtered word sets (D-6); the hint never blocks Keep.

**Likely files:** `src/related/repeated.ts`, `src/ui/inbox/RepeatedHint.tsx`, `e2e/repeated.spec.ts`.

**Files changed:**
- `related`: `src/related/repeated.ts` (new: `findRepeated`), `src/related/words.ts` (new: `wordsOf`, moved out of `index.ts` so both checks share it), `src/related/index.ts` (modified: uses `words.ts`, exports `findRepeated`)
- `ui`: `src/ui/inbox/RepeatedHint.tsx` (new), `src/ui/inbox/useRepeated.ts` (new), `src/ui/inbox/DraftReview.tsx` (modified: shows the hint)
- Tests: `src/related/repeated.test.ts` (new, TC-026), `e2e/repeated.spec.ts` (new, E2E-006 / TC-006, plus hostile title)

### T-010: Export notes as a Markdown zip

| Field | Value |
|:------|:------|
| **Blocked by** | T-007 (links must exist to export) |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `export`, `ui` |
| **Test Cases** | TC-027, TC-004, E2E-004, TC-042, TC-SEC-003, TC-SEC-004 |
| **Requirements** | R-010 |

**What it delivers:** Export downloads `commonplace-export.zip` with one `.md` per note, standard relative links between notes and images in `attachments/`.

**Acceptance Criteria:**
- [x] Add an Export button to the storage-full message (`src/ui/StorageFull.tsx`) that runs this export (moved from T-005 by the user).
- [x] Links are standard relative Markdown links `[Note Title](note-title.md)` using final filenames; **no wiki links** (R-010, D-8, D-17).
- [x] Front matter keys `title`, `tags`, `captured`, `source`, each value `JSON.stringify`-ed; `source` passes `safeHttpUrl` (M-3, M-7).
- [x] `escapeBody()`: `<` → `&lt;`, `[[`/`![[` escaped, line-leading fences and `{{` neutralised (M-3).
- [x] `safeFilename()` per M-4, NFC + lowercase clash check with `-2`, `-3`; attachments `attachments/<uuid>.<ext>` from the sniffed type; every path matches `^(attachments/)?[^/\\]+$`.
- [x] `jszip` ≥3.10.1, pinned. Wires the T-005 storage-full Export button.

**Likely files:** `src/export/buildExport.ts`, `src/export/safeFilename.ts`, `src/export/escape.ts`, `src/ui/ExportButton.tsx`, `e2e/export.spec.ts`.

**Files changed:**
- `export` (new): `src/export/index.ts`, `src/export/buildExport.ts`, `src/export/escape.ts` (`escapeBody`, `escapeLinkText`, `encodeLinkTarget`, `frontMatterValue`), `src/export/safeFilename.ts` (`safeFilename`, `assignFilenames`)
- `ui`: `src/ui/ExportButton.tsx` (new), `src/ui/StorageFull.tsx` (modified: Export button), `src/ui/App.tsx` (modified: Export .zip in the Notes header)
- Dependency: `package.json`, `package-lock.json` (modified: `jszip` 3.10.1, pinned)
- Tests: `src/export/buildExport.test.ts` (new, TC-027, TC-SEC-003, TC-SEC-004), `src/export/safeFilename.test.ts` (new, TC-SEC-004), `e2e/export.spec.ts` (new, E2E-004 / TC-004), `e2e/storage-full.spec.ts` (modified: the Export button is now expected in the message, plus a download test)

### T-011: Worth watching? classifies findings with the default rules

| Field | Value |
|:------|:------|
| **Blocked by** | T-004 (findings are saved and validated by the note) |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `rules`, `notes`, `ui` |
| **Test Cases** | TC-028, TC-029, TC-030, TC-005, E2E-005 |
| **Requirements** | R-011, R-012, R-013 |

**What it delivers:** on a note, the user enters goal, what was reviewed, segment, reference and claims, clicks Classify and sees the verdict and reason ("Based on your findings"), with claims listed separately.

**Acceptance Criteria:**
- [x] `rules/` is pure (no React, no storage): `parseRules(md)` → `{ok, rules}` / `{ok:false, error:{row,message}}`; `classify(rules, findings)` first match wins; `always` row required (D-11, D-15).
- [x] Findings caps enforced in `notes` on write (M-12, moved from T-004): goal ≤500, claims ≤50 each ≤500, `reference.supports` ≤500, and a type guard for the enums and `mm:ss`; covered by TC-SEC-012's findings cases.
- [x] Parsing into `Map`s with a fixed field list in code; placeholders resolved by a `switch`, URLs returned as tagged segments that `ui` renders through `safeHttpUrl` (M-6, M-7).
- [x] `public/rules/viewing-rules.md` holds the design's default table and Signals section.
- [x] Claim statuses come from the reviewer, never the rules (D-20).

**Likely files:** `src/rules/parseRules.ts`, `src/rules/classify.ts`, `public/rules/viewing-rules.md`, `src/ui/watch/WorthWatching.tsx`, `e2e/classify.spec.ts`.

**Files changed:**
- `rules` (new): `src/rules/index.ts`, `src/rules/types.ts`, `src/rules/signals.ts` (fixed field, verdict and placeholder `Map`s), `src/rules/parseRules.ts`, `src/rules/parseCondition.ts`, `src/rules/classify.ts`; data: `public/rules/viewing-rules.md` (new)
- `notes`: `src/notes/types.ts` (modified: `Findings`, `Claim`, `Note.findings`), `src/notes/findingsFields.ts` (new: `prepareFindings`, the M-12 caps and type guard), `src/notes/findings.ts` (new: `saveFindings`), `src/notes/notes.ts` (modified: `rewriteNote` shared by `updateNote` and `saveFindings`), `src/notes/index.ts` (modified: exports)
- `ui`: `src/ui/watch/WorthWatching.tsx`, `FindingsFields.tsx`, `ClaimsFields.tsx`, `Verdict.tsx`, `useWorthWatching.ts`, `useRules.ts`, `findingsForm.ts` (all new), `src/ui/SelectField.tsx` (new), `src/ui/notes/NoteView.tsx` (modified: renders the panel), `src/ui/app.css` (modified)
- Tests: `src/rules/classify.test.ts` (new, TC-029, TC-030), `src/rules/parseRules.test.ts` (new, grammar and M-6 refusals), `src/notes/findings.test.ts` (new, TC-028, TC-SEC-012 findings cases), `src/ui/watch/findingsForm.test.ts` (new), `e2e/classify.spec.ts` (new, E2E-005 / TC-005, plus TC-028, TC-SEC-012 and TC-029 at the screen)

### T-012: Rules load at runtime; custom file; invalid-rules errors

| Field | Value |
|:------|:------|
| **Blocked by** | T-011 |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `rules`, `ui` |
| **Test Cases** | TC-031, TC-032, TC-033, TC-008, E2E-008, TC-013, E2E-013, TC-SEC-006 |
| **Requirements** | R-014, R-015 |

**What it delivers:** edits to the served rules file apply on the next Classify without a rebuild; a loaded custom file applies to this tab with a "Using custom rules from <file> (this tab only)" banner; bad rules show a row-level error and no verdict.

**Acceptance Criteria:**
- [x] `fetch('/rules/viewing-rules.md', {cache:'no-store'})` on every classification; the constant path is the only `fetch` in the app (D-12).
- [x] Custom file: `file.size` ≤256 KB checked before `.text()`; ≤200 rows, ≤10 conditions per row, ≤500 chars per cell, ≤50 placeholders per reason; `__proto__`, `constructor`, `prototype`, unknown fields → row error (D-21, M-6).
- [x] Never falls back to earlier rules (D-22); fetch failure → "Rules error: could not load the rules file".
- [x] Parser is single-pass with no backtracking regexes. (Heading and `AND` splitting are now hand-read; the few regexes left are anchored with no overlapping quantifiers and run on lines or cells that are length-capped.)

**Likely files:** `src/rules/limits.ts`, `src/ui/watch/loadRules.ts`, `src/ui/watch/RulesBanner.tsx`, `e2e/rules-runtime.spec.ts`, `e2e/rules-invalid.spec.ts`, `fixtures/hostile/rules/*`.

**Files changed:**
- `rules`: `src/rules/limits.ts` (new: `LIMITS`), `src/rules/index.ts` (modified: exports `LIMITS`), `src/rules/parseRules.ts` (modified: file, row, cell, condition and placeholder caps; hand-read headings, `AND` split and cell split)
- `ui`: `src/ui/watch/loadRules.ts` (new: `loadRules`, `readCustomRules`), `src/ui/watch/RulesBanner.tsx` (new: "Load custom rules…" button and banner), `src/ui/watch/useRules.ts` (modified: runtime `current()`, in-memory custom file), `src/ui/watch/useWorthWatching.ts` (modified: reads the rules on each Classify, clears the verdict when they are unusable), `src/ui/watch/WorthWatching.tsx` (modified), `src/ui/app.css` (modified: banner)
- Tests: `src/rules/limits.test.ts` (new, TC-SEC-006, TC-032 caps), `src/ui/watch/loadRules.test.ts` (new, TC-031, TC-032, TC-033, TC-SEC-006), `e2e/rules-runtime.spec.ts` (new, E2E-008 / TC-008), `e2e/rules-invalid.spec.ts` (new, E2E-013 / TC-013, TC-033, TC-SEC-006 at the screen), `e2e/fixtures/watch.ts` (new), `e2e/fixtures/rules-custom-watch.md` and `e2e/fixtures/rules-maybe.md` (new)

### T-013: Standalone single-file demo

| Field | Value |
|:------|:------|
| **Blocked by** | T-012 (custom-file load must work in the demo) |
| **Status** | done |
| **Complexity** | M |
| **Stacks / modules** | frontend · `ui`, build config |
| **Test Cases** | TC-034, TC-009, E2E-009, TC-SEC-001 |
| **Requirements** | R-016 |

**What it delivers:** `npm run build:demo` produces one HTML file that classifies findings with embedded default rules when opened from disk.

**Acceptance Criteria:**
- [x] `vite-plugin-singlefile` build embeds the default rules as text; hash-based CSP (`script-src 'sha256-…' 'wasm-unsafe-eval'`, `style-src 'sha256-…'`), never `'unsafe-inline'` (D-13, M-1).
- [x] **No OCR in the demo:** upload shows "Upload needs the served app" and stores nothing (D-13).
- [x] Own DB name and banner "demo: do not store sensitive screenshots" (M-11).
- [x] TC-SEC-001 covers both served and demo CSP and the insecure-context message from T-001.

**Likely files:** `vite.demo.config.ts`, `scripts/csp-hashes.mjs`, `src/ui/demoMode.ts`, `e2e/demo.spec.ts`.

**Files changed:**
- Build config and tooling: `vite.demo.config.ts` (new), `scripts/csp-hashes.mjs` (new), `scripts/csp-hashes.d.mts` (new), `package.json` (modified: `build:demo`, `vite-plugin-singlefile` 2.3.4), `package-lock.json` (modified), `.gitignore` (modified: `dist-demo/`), `eslint.config.js` (modified: ignore `dist-demo/`), `tsconfig.json` (modified: include `vite.demo.config.ts`), `playwright.config.ts` (modified: `demo-build` and `demo` projects), `.github/workflows/ci.yml` (modified: runs the `demo` project)
- App: `src/ui/demoMode.ts` (new), `src/env.d.ts` (new), `src/ui/inbox/DemoInbox.tsx` (new), `src/ui/App.tsx` (modified: demo banner), `src/ui/inbox/Inbox.tsx` (modified: demo upload box), `src/ui/inbox/useDraftForm.ts` (modified: `openKeptNote` exported), `src/ui/watch/loadRules.ts` (modified: embedded rules), `src/notes/db.ts` (modified: database name from `VITE_DB_NAME`)
- Tests: `tooling/csp-hashes.test.ts` (new), `tooling/demo-build.test.ts` (new), `src/notes/db.test.ts` (new), `src/ui/watch/loadRules.test.ts` (modified: demo cases added), `e2e/demo.spec.ts` (new), `e2e/demo.setup.ts` (new), `e2e/csp.spec.ts` (new)

### T-014: Delete all data and safe note routes

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `notes`, `ui` |
| **Test Cases** | TC-SEC-011, E2E-016, TC-SEC-015, E2E-017 |
| **Requirements** | R-005 (D-24); security M-11 |

**What it delivers:** Settings → Delete all data (with confirm) removes everything, or tells the user to close other tabs; bad note links show "Note not found".

**Acceptance Criteria:**
- [x] Deleting notes also removes them from the search index (`search` `remove`, built in T-006). (Delete all is the only delete; it calls `remove` for every note: `clearSearchIndex` in `src/ui/notes/noteSearch.ts`.)
- [x] Delete all: cancel OCR, close connections on `versionchange`, `deleteDatabase`, `onblocked` → "Close other Commonplace tabs", clear search index, revoke blob URLs, reload (M-11).
- [x] Route ids validated as UUID before any DB call; unknown ids and failures show "Note not found" without echoing the id.

**Likely files:** `src/notes/deleteAll.ts`, `src/ui/settings/Settings.tsx`, `src/ui/routes.ts`, `e2e/delete-all.spec.ts`, `e2e/routes.spec.ts`.

**Files changed:**
- notes: `src/notes/deleteAll.ts` (new: `deleteAllData`), `src/notes/db.ts` (modified: `blocking` closes the connection, `databaseName`), `src/notes/index.ts` (modified: exports)
- ui: `src/ui/settings/Settings.tsx` (new), `src/ui/settings/useDeleteAll.ts` (new), `src/ui/settings/deleteEverything.ts` (new), `src/ui/blobUrls.ts` (new), `src/ui/useAttachmentUrl.ts` (modified: tracked blob URLs), `src/ui/notes/noteSearch.ts` (modified: `clearSearchIndex`), `src/ui/routes.ts` (modified: `note-not-found`), `src/ui/App.tsx` (modified: Settings in the Notes header, not-found screen), `src/ui/messages.ts` (modified: `NOTE_NOT_FOUND`), `src/ui/notes/NoteView.tsx` (modified: "Note not found"), `src/ui/app.css` (modified)
- Tests: `src/notes/deleteAll.test.ts` (new, TC-SEC-011), `src/ui/settings/deleteEverything.test.ts` (new, TC-SEC-011), `src/ui/routes.test.ts` (modified: TC-SEC-015, non-UUID ids are not found instead of the Inbox), `e2e/delete-all.spec.ts` (new, E2E-016 / TC-SEC-011), `e2e/routes.spec.ts` (new, E2E-017 / TC-SEC-015), `e2e/empty-state.spec.ts` (modified: malformed note id and missing note now "Note not found")

### T-015: Hostile content renders as text everywhere

| Field | Value |
|:------|:------|
| **Blocked by** | T-003, T-008, T-011 (all render surfaces exist) |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `ui`, `notes` |
| **Test Cases** | TC-SEC-007, E2E-018, TC-041 |
| **Requirements** | R-002, R-010, R-012 (security F-7) |

**What it delivers:** a script or `javascript:` payload in any title, text, tag, URL, claim, reason or graph label is shown as plain text and is never a live link.

**Acceptance Criteria:**
- [x] Demo build: an E2E test that Delete all data clears only `commonplace-demo` (moved from T-014 by the user).
- [x] Full `safeHttpUrl` table from TC-SEC-007 passes; every `href` in `src/ui` goes through it (grep check in the test).
- [x] No banned APIs in `src/`: `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, Markdown-to-HTML.
- [x] Manual cross-browser smoke (TC-041) on Chrome, Edge, Firefox, Safari. *(Handed off to the user as a manual check, 2026-12-02; see manual-test-checklist.md.)*

**Likely files:** `src/notes/safeUrl.test.ts`, `src/ui/SafeLink.tsx`, `e2e/hostile-content.spec.ts`.

**Files changed:**
- Tests: `src/ui/safeRendering.test.ts` (new, TC-SEC-007: banned APIs, Markdown libraries, every `href` and `src` in `src/ui`), `e2e/hostile-content.spec.ts` (new, E2E-018 / TC-SEC-007: the sweep of every screen), `e2e/demo.spec.ts` (modified: E2E-016 in the demo build, Delete all clears only `commonplace-demo`)
- Docs: `.sdlc/commonplace-prototype/manual-test-checklist.md` (new, TC-041)
- No production code changed: the sweep found no failing spot. `src/notes/safeUrl.test.ts` already held the full TC-SEC-007 table.

### T-016 *(P1, optional)*: Show the matched rule row

| Field | Value |
|:------|:------|
| **Blocked by** | T-011 |
| **Status** | pending |
| **Complexity** | S |
| **Stacks / modules** | frontend · `rules`, `ui` |
| **Test Cases** | TC-038, TC-016, E2E-021 |
| **Requirements** | R-101 |

**What it delivers:** under the reason the panel shows "Matched rule row N".

**Acceptance Criteria:**
- [ ] `classify` returns `matchedRow` (1-based table row) (D-26).

**Likely files:** `src/rules/classify.ts`, `src/ui/watch/Verdict.tsx`, `e2e/matched-row.spec.ts`.

### T-017 *(P1, optional)*: Watch a folder while the tab is open

| Field | Value |
|:------|:------|
| **Blocked by** | T-003 |
| **Status** | pending |
| **Complexity** | M |
| **Stacks / modules** | frontend · `capture`, `ui` |
| **Test Cases** | TC-036, TC-037, TC-SEC-013 |
| **Requirements** | R-100 |

**What it delivers:** in Chrome or Edge, a new image saved into a chosen folder becomes a draft within 10 s; elsewhere the control is hidden with "Folder watch needs Chrome or Edge".

**Acceptance Criteria:**
- [ ] `showDirectoryPicker({mode:'read'})`, handle in memory only; poll every 5 s (D-16).
- [ ] Ignore files older than the watch start; dedupe on `name+size+lastModified`; ≤10 new files per poll; ≤20 pending drafts; skip files whose size changed since the last poll; same validator as upload (M-13).

**Likely files:** `src/capture/folderWatch.ts`, `src/ui/inbox/WatchFolder.tsx`, `fixtures/hostile/fakeDirectoryHandle.ts`.

---

### T-018: Neutralise unsafe Markdown links in exported note text

| Field | Value |
|:------|:------|
| **Blocked by** | T-010 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `export` |
| **Test Cases** | TC-SEC-016 |
| **Requirements** | R-010; security F-3 / M-3 (gap found in T-010, added by the user 2026-12-01) |

**What it delivers:** an exported note can't carry a clickable `javascript:`, `data:` or other non-http(s) link, or an executable inline query, into a Markdown viewer.

**Acceptance Criteria:**
- [x] In exported note bodies, Markdown links and autolinks whose target is not `http(s)` (checked with `safeHttpUrl`) are written as plain text, not as links.
- [x] Inline-code query prefixes used by viewer plugins (e.g. `` `= `` and `` `$= ``) are neutralised like the fences M-3 already handles.
- [x] Safe `http(s)` links in note text are kept as written.

**Likely files:** `src/export/escape.ts`, `src/export/buildExport.test.ts`.

**Files changed:**
- `export`: `src/export/escape.ts` (modified: `escapeBody` now also runs `neutraliseUnsafeLinks` and `neutraliseQueryPrefixes`; imports `safeHttpUrl` from `notes`)
- Tests: `src/export/buildExport.test.ts` (modified: new `describe('buildExport links in note text')`, TC-SEC-016; existing tests unchanged)

### T-019: "Use default rules" button on the custom-rules banner

| Field | Value |
|:------|:------|
| **Blocked by** | T-012 |
| **Status** | done |
| **Complexity** | S |
| **Stacks / modules** | frontend · `ui` |
| **Test Cases** | (add with the task) |
| **Requirements** | R-014 (added by the user, 2026-12-02, after T-012) |

**What it delivers:** a user who loaded a custom rules file can return to the served default rules without reloading the page.

**Acceptance Criteria:**
- [x] The custom-rules banner has a **Use default rules** button that drops the in-memory custom file; the next Classify reads `/rules/viewing-rules.md`.
- [x] The banner disappears once default rules are in use.

**Likely files:** `src/ui/watch/RulesBanner.tsx`, `src/ui/watch/useRules.ts`, an E2E test.

**Files changed:**
- `ui`: `src/ui/watch/useRules.ts` (modified: `holdCustomRules`, `dropCustomRules`, `loadHeldRules` exported; hook gains `useDefault`, which also clears the error), `src/ui/watch/RulesBanner.tsx` (modified: **Use default rules** button, new `onUseDefault` prop), `src/ui/watch/WorthWatching.tsx` (modified: passes `rules.useDefault`), `src/ui/app.css` (modified: banner paragraph margin)
- Tests: `src/ui/watch/useRules.test.ts` (new, proposed TC-043), `e2e/rules-default.spec.ts` (new, proposed E2E-022), `e2e/demo.spec.ts` (modified: one test added for the demo build)

## Coverage Check

| Item | Result |
|------|--------|
| Requirements R-001..R-016, R-100, R-101 | Each in ≥1 task (R-005 spans T-001, T-002, T-004, T-005, T-014) |
| 57 test cases (42 `TC-`, 15 `TC-SEC-`) | Each in exactly one task, including the 4 manual cases |
| 21 E2E cases | Each in exactly one task (registry in test-plan.md) |
| Security mitigations M-1..M-16 | M-1 T-013; M-2 T-001; M-3, M-4 T-010; M-5, M-8, M-9, M-10, M-14 T-003 (M-5 upload half T-002, M-10 keep half T-002); M-6 T-011/T-012; M-7 T-003/T-015; M-11 T-014/T-013; M-12 T-004 (findings caps T-011); M-13 T-017; M-15, M-16 T-001 |
| `GD-` cases | None (not AI-driven) |

## Open Questions (user to check)

- **Q-P1** 25 MP rejection text: "Image is too large: max 25 megapixels"? *Recommended:* yes.
- **Q-P2** Graph gets an accessible node list beside the canvas (T-008) so keyboard users and E2E can open nodes? *Recommended:* yes.
- **Q-P3** Spec TL;DR still says "standard relative links; wiki links" while R-010, D-8 and D-17 say standard relative links only. Plan follows R-010 (no wiki links). *Recommended:* tidy the TL;DR in a later back-propagation.
- **Q-P4** Wireframes for the screens listed in user-flows.md before T-002? *Recommended:* one sketch per screen is enough.
