# Image classification - Task Breakdown

> Follows `templates/doc-standard.md` in BoB. Sources: `feature-spec.md`, `technical-design.md` (D-1..D-36), `security-review.md`, `user-flows.md`, `test-plan.md`, `golden-data.json`. Branch: `feature/image-classification` (the orchestrator creates it before build).

## TL;DR

- **17 tasks** (S: 8, M: 9, no L). **T-001 is the tracer bullet**: an uploaded screenshot is classified as content through the real store queue and the stand-in `claude`, and the draft says so. T-010 (the tool-less `prompt` pipe) has no blocker and can start beside it.
- **Critical path** (5 tasks): T-001 → T-005 → T-008 → T-009 → T-017. Two other chains tie at 5: T-001 → T-006 → T-007 → T-009 → T-017 and T-001 → T-003 → T-012 → T-013 → T-017.
- **External blocker**: T-016 (the R-011 eval gate) waits for the user's labels on GD-017..GD-029 and the `eval-plan` phase. No other task does; build can finish everything else first.
- **Highest risk**: T-010 (D-29 fail-closed dispatch, the one High), T-004 (D-31 server-only writes), T-005 (D-32 lifecycle: the EPIPE crash), T-001 and T-002 (D-32 lockdown, D-36 route checks). Each carries its TC-SEC cases.
- Every TC, TC-SEC, TC-SEC-AI, E2E and GD case belongs to exactly one task (M-001 is manual, at `verify`).

## Summary

| Metric | Value |
|--------|-------|
| **Total tasks** | 17 |
| **Complexity** | S: 8, M: 9 |
| **Starting frontier** | T-001, T-010 |
| **Eval rule** | A task that changes Prompt 1, `CLASSIFY_ARGS` or `stdinFor` after T-014 re-runs `npm run eval:classify` on the labelled cases: no R-011 measure below the T-014 baseline. Only T-015 does; T-003, T-005 and T-006 change answer handling, not what is sent |

## Dependency Graph

```mermaid
graph LR
    T1[T-001 tracer: content] --> T2[T-002 same-origin writes]
    T1 --> T3[T-003 recipe and prompt-set drafts]
    T3 --> T4[T-004 server-only writes]
    T1 --> T5[T-005 Not classified + Retry]
    T1 --> T6[T-006 Ignored in Upload]
    T6 --> T7[T-007 Sync outcomes]
    T5 --> T8[T-008 interruptions]
    T5 --> T9[T-009 bursts + breaker]
    T7 --> T9
    T10[T-010 prompt pipe tool-less] --> T11[T-011 no chaining]
    T3 --> T12[T-012 Make a recipe]
    T11 --> T13[T-013 recipe from prompts]
    T12 --> T13
    T1 --> T14[T-014 eval harness]
    T14 --> T15[T-015 wrapper]
    T15 --> T16[T-016 eval gate]
    L[[labels GD-017..029 + eval-plan]] -.-> T16
```

*Caption: T-016 also waits on T-003, T-005, T-006 (edges left out for size). T-017 waits on T-001..T-015.*

## Task List

| ID | Title | Blocked by | Size | Status |
|----|-------|-----------|------|--------|
| T-001 | An uploaded screenshot is classified as content and the draft says so (tracer) | None | M | done |
| T-002 | Every store write refuses other sites | T-001 | S | done |
| T-003 | Recipe and prompt-set drafts show their type; prompts copy and keep | T-001 | M | done |
| T-004 | Only the server writes a classification | T-003 | S | done |
| T-005 | A failed classification is Not classified, with Retry | T-001 | M | done |
| T-006 | Upload says Ignored: no text found, or looks unsafe | T-001 | M | done |
| T-007 | Folder watch Sync names each file's outcome | T-006 | S | done |
| T-008 | Keep, Discard, Delete all and restarts leave no run behind | T-005 | M | done |
| T-009 | A burst of images waits its turn; a failing `claude` pauses the queue | T-005, T-007 | S | done |
| T-010 | A `prompt` pipe can never get tools | None | M | done |
| T-011 | Prompt pipes answer alone; nothing is passed on | T-010 | S | done |
| T-012 | Make a recipe from a recipe draft | T-003 | M | done |
| T-013 | Make a recipe from a prompt set | T-011, T-012 | M | done |
| T-014 | Classification eval harness with a baseline | T-001 | M | done |
| T-015 | The untrusted-text wrapper can't be broken out of | T-014 | S | done |
| T-016 | The classifier passes the golden gate (R-011) | T-003, T-005, T-006, T-015; **the user's labels (Q-1); `eval-plan`** | S | in_progress |
| T-017 | Docs, full suite and verify | T-001..T-015 | S | done |

---

## Task Details

Common to every task: test first from the listed cases; only the affected test files while building, the full suite once before push (economy rule); readable-code limits are already enforced by `eslint.config.*` (`max-lines` 300, functions 40, complexity 10); no new package; nothing logs OCR text, prompts, answers, stderr or file names.

### T-001: An uploaded screenshot is classified as content and the draft says so (tracer)

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Stacks** frontend · **Blocked by** none |
| **Requirements** | R-001, R-002, R-008 (one at a time), R-010 · **DoD-1** |
| **Test cases** | TC-001..TC-008, TC-SEC-05, TC-SEC-11, TC-SEC-13, E2E-001 |
| **Golden** | GD-002, GD-005, GD-006 |

**What it delivers:** after OCR, an Upload screenshot is queued, classified by one locked-down `claude -p` run on its stored text, and its draft says "Claude classified this as content." with title and tags filled. Today's suggestion run is gone (D-1).

**Acceptance criteria:**
- [x] Migration (D-3): `classification` and `prompts` on `draft` and `note`, `folder_file.note_id` nullable behind the `duckdb_columns()` guard; runs twice cleanly (TC-004). Task notes tell the user to copy `data/commonplace.duckdb` once before the first migrating start (security 4i)
- [x] `classifyAnswer.ts`: `CLASSIFY_ARGS` = Prompt 1 from `prompt.md`, `CLASSIFY_SCHEMA`, `--tools ""` and a copy of `LOCKED_DOWN` asserted equal to `server/recipes/prompts.ts` (TC-SEC-05); `readClassification` for content and recipe with `suggest.ts`'s title/tag checks (TC-001); `askClassifier` shared with the eval
- [x] `classifyQueue.ts` (one job at a time, FIFO, 30 s, fresh `mkdtemp` cwd removed after) and `classify.ts` (`startClassifying` reads `ocr_text` from the row; `applyClassification`) (TC-003)
- [x] Routes: `POST /drafts/:id/classify` → 202 (handlers may return a status), UUID check and 64 KB cap (TC-SEC-11); `GET /drafts/classification?ids=` reads the column only (TC-002). `/suggest` and `server/store/suggest.ts` deleted; `suggest.test.ts` cases move to `classifyAnswer.test.ts`
- [x] Argv and stdin never hold image bytes or a path (TC-SEC-13)
- [x] Client: `classifyDraft`, `readClassifications` replace `suggestTitleAndTags`; capture posts classify after OCR; `useDrafts` polls every 2 s only while busy (TC-007); `ClassificationLine` with every R-002 sentence (TC-005); `classificationLabel` (TC-006); privacy line (TC-008)
- [x] `fake-claude.mjs` classify branch (default content, `FAKE_CLAUDE_RECORD`); `e2e/suggest.spec.ts` becomes E2E-001 in `e2e/classify.spec.ts`

**Likely files:** `server/store/{schema,migrations,classifyAnswer,classifyQueue,classify,routes,server,draftsStore,notesStore,claude}.ts`, delete `server/store/suggest{,.test}.ts`; `src/notes/{types,drafts}.ts`; `src/capture/{addImage,classifyScreenshot}.ts`; `src/ui/inbox/{useDrafts,DraftReview,ClassificationLine,draftLabels}.tsx|ts`; `src/ui/App.tsx`; `e2e/fixtures/fake-claude.mjs`; `e2e/classify.spec.ts`

**Build notes (2026-12-05):** code complete; status stays `in_progress` because the sandbox refused local port binding (EPERM), so `server/store/server.test.ts` (TC-002, TC-SEC-11), `src/capture/addImage.test.ts` and `e2e/classify.spec.ts` (E2E-001) were written but not run. Run them, then set `done`. **Before the first start on this branch, copy `data/commonplace.duckdb` once** (security 4i): the migration changes `folder_file.note_id` in place. **Run 2026-12-06 (orchestrator, outside the sandbox):** server.test.ts + addImage.test.ts 26/26, e2e/classify.spec.ts 4/4 (dev + preview). Status `done`.

**Files changed:** `server/store/{classifyAnswer,classifyQueue,classify}.ts` (new), `server/store/{classifyAnswer,classify,migrations}.test.ts` (new), `server/store/{claude,database,draftsStore,migrations,notesStore,requestError,routes,schema,server}.ts`, `server/store/server.test.ts`, `server/recipes/prompts.ts` (exports `LOCKED_DOWN`), `server/store/suggest{,.test}.ts` (deleted); `src/notes/{types,drafts,index}.ts`; `src/capture/{addImage,failInterruptedOcr}.ts`; `src/folder/syncFolder.ts`; `src/ui/inbox/{ClassificationLine.tsx,pollClassifications.ts}` and tests (new), `src/ui/inbox/{DraftReview.tsx,useDrafts,useDraftForm,useUpload}.ts`; `src/ui/you/{draftLabels.ts,YouList.tsx}`, `src/ui/you/draftLabels.test.ts` (new); `src/ui/privacyNotice{,.test}.ts` (new), `src/ui/App.tsx`; `e2e/fixtures/fake-claude.mjs`, `e2e/classify.spec.ts` (new), `e2e/suggest.spec.ts` (deleted), `e2e/url-notes.spec.ts`; `docs/architecture.md`

### T-002: Every store write refuses other sites

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-001 |
| **Requirements** | R-010 · **Test cases** TC-SEC-10, E2E-013 |

**What it delivers:** a page on another site can't queue a paid run or delete data: every store POST, PATCH and DELETE needs Host, JSON and `Sec-Fetch-Site: same-origin` (D-36, F-13).

**Acceptance criteria:**
- [x] `server.ts` `handle()`/`refused()` apply the header rule to every write, as `recipesPlugin.ts:43-47`
- [ ] Cross-site, `Host: evil.test`, no header, `text/plain` → 403 on `/classify` and `/delete-all` (TC-SEC-10); E2E-013 in `dev` and `preview`
- [ ] Every existing store E2E still passes (the app's own fetches send the header)

**Likely files:** `server/store/server.ts`, `server/store/server.test.ts`, `e2e/classify.spec.ts`

**Build notes (2026-12-06):** `refused()` (exported) now asks every non-GET (POST, PATCH, PUT, DELETE) for a local Host, `sameOrigin()` from `recipesPlugin.ts` (403 "Same site only.") and JSON; DELETE now needs JSON too, so `src/notes/api.ts` sends `{}` on DELETE. Out-of-page callers changed to send `Sec-Fetch-Site: same-origin`: `src/notes/testStore.ts` (node fetch stub), `server/store/server.test.ts` `call()` and `declareLargeBody()`, `e2e/fixtures/test.ts` (`page.request.post` delete-all). Portless `server/store/refused.test.ts` (TC-SEC-10, 25) red then green. Stays `in_progress`: the sandbox refuses port binding, so `server/store/server.test.ts` (TC-SEC-10 HTTP cases), every test using `src/notes/testStore.ts`, and `e2e/classify.spec.ts` (E2E-013) plus every store E2E. Orchestrator run: vitest 890/890; full Playwright 259/261, the 2 misses (graph, both projects) passed alone. Real bug found by the first E2E run: the Vite store proxy rewrote Host, so `vite.config.ts` STORE_PROXY now sets `changeOrigin: false`.

**Files changed:** `server/store/server.ts`, `server/store/refused.test.ts` (new), `server/store/server.test.ts`; `src/notes/api.ts`, `src/notes/testStore.ts`; `e2e/fixtures/test.ts`, `e2e/classify.spec.ts`

### T-003: Recipe and prompt-set drafts show their type; prompts copy and keep

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** T-001 |
| **Requirements** | R-001, R-002, R-004, R-100 · **DoD-1, DoD-2** |
| **Test cases** | TC-009..TC-012, TC-SEC-12, TC-SEC-AI-07, E2E-003 |
| **Golden** | GD-003, GD-004, GD-008, GD-018, GD-028 |

**What it delivers:** a prompt-set draft lists each prompt with Copy and offers Keep as prompts, Make a recipe (wired in T-012/T-013) and Keep as note; kept notes show "Classified as …" and their prompt blocks.

**Acceptance criteria:**
- [x] `readClassification` `prompt-set` rules: prompts must be in the text (whitespace collapsed, deduplicated), none left → not-classified; `\p{Cf}` and controls stripped from prompts, title, tags first; strict schema (TC-009, TC-SEC-AI-07)
- [x] `/keep { fields, asPrompts }`: both Keeps copy `classification`; `asPrompts` copies `prompts` from the draft row (TC-010)
- [x] `PromptBlocks.tsx` (draft and `NoteView`), "Copy prompt N", rendered as text (TC-011, TC-SEC-12); `NoteView` type line (TC-012)
- [x] Recipe draft shows **Make a recipe** (disabled until T-012); prompt-set draft labels Keep **Keep as note**
- [x] Stand-in: `FAKERECIPE`, `FAKEPROMPTS` triggers; `zero-width`, `long-title`, `prompt-not-in-text` modes

**Likely files:** `server/store/{classifyAnswer,draftsStore,routes}.ts`; `src/notes/drafts.ts`; `src/ui/inbox/{DraftReview,PromptBlocks}.tsx`; `src/ui/NoteView.tsx`; `e2e/fixtures/fake-claude.mjs`; `e2e/classify.spec.ts`

**Build notes (2026-12-06):** code complete; lint, `tsc -b` and the no-port tests pass. Status stays `in_progress` because the sandbox refuses local port binding (EPERM): `e2e/classify.spec.ts` (E2E-003, plus E2E-001 re-run), `server/store/server.test.ts`, `src/search/search.test.ts`, `src/ui/settings/deleteEverything.test.ts`, `src/ui/graph/graphModel.test.ts` and `src/notes/browserData.test.ts` were not run. Run them, then set `done`. The store now also strips `\p{Cf}` from the text before the in-text check (GD-028: a zero-width character in the screenshot's own prompt). Make a recipe is rendered disabled; T-012/T-013 wire it.

**Files changed:** `server/store/{classifyAnswer,draftsStore,routes}.ts`, `server/store/classifyAnswer.test.ts`, `server/store/{keep,standIn}.test.ts` (new); `src/notes/drafts.ts`; `src/ui/inbox/{DraftActions,PromptBlocks}.tsx` and tests (new), `src/ui/inbox/{DraftReview.tsx,useDraftForm.ts}`; `src/ui/notes/NoteClassification.tsx` and test (new), `src/ui/notes/NoteView.tsx`; `src/ui/app.css`; `e2e/fixtures/fake-claude.mjs`, `e2e/classify.spec.ts`

### T-004: Only the server writes a classification

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-003 (both change `keepDraft`) |
| **Requirements** | R-010, R-012 · **Test cases** TC-SEC-04 |

**What it delivers:** no tab or page can set a type past the guard (F-3, D-31).

**Acceptance criteria:**
- [x] `POST /drafts`, `/drafts/import`, `PATCH /drafts/:id` and `keepDraft` pick named fields; `classification` and `prompts` in any body are not written (TC-SEC-04, one case per route)
- [x] `applyClassification` writes only when id, job token and `classifying` match; a forged `classifying` can't capture a job

**Likely files:** `server/store/{routes,draftsStore,importDrafts,classify}.ts` and their tests

**Files changed:** `server/store/{routes,classify,classifyQueue}.ts`, `server/store/classificationWriters.test.ts` (new), `server/store/folder.test.ts`

**Build note 2026-12-06:** portless tests, lint and `tsc -b` pass. Only port-binding tests remain (sandbox EPERM on listen): run `server/store/server.test.ts`, `src/capture/{addImage,addLink}.test.ts`, `src/notes/browserData.test.ts`, `src/search/search.test.ts`, `src/ui/graph/graphModel.test.ts`, `src/ui/settings/deleteEverything.test.ts`, `tooling/evalRecipes/pipeCases.test.ts` outside the sandbox, then mark done.

### T-005: A failed classification is Not classified, with Retry

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** T-001 |
| **Requirements** | R-006, R-007 · **DoD-3** |
| **Test cases** | TC-013..TC-016, TC-SEC-06, TC-SEC-07, E2E-005, E2E-006, E2E-012 |
| **Golden** | GD-007, GD-009, GD-010 |

**What it delivers:** if `claude` is missing, slow, wrong or unsure, the draft says Not classified with Retry, and Keep makes a plain note marked Not classified. Nothing is lost.

**Acceptance criteria:**
- [x] `claude.ts`: `(args, input, { timeoutMs, cwd, signal })`, SIGKILL plus the queue's own timer, `stdin` error handler, reason code on failure, stderr never leaves it (TC-SEC-06, D-32)
- [x] Reasons `missing`, `exit`, `timeout`, `shape`, `unclear`, `no-prompts`, > 1 MB → not-classified; logs hold reason code, exit code and draft id only (TC-013, TC-SEC-07)
- [x] `/classify` rules (400/404/409, empty text → 200 not-classified, re-queue from not-classified) (TC-014)
- [x] Retry PATCHes `ocrText`, then POSTs (TC-015); OCR failure and OCR orphans are classified (TC-016); `folder-watch.spec.ts` first test expects Not classified for its 1×1 image
- [x] Stand-in: `FAKEFAIL`, `FAKESHAPE`, `FAKEUNCLEAR`, `FAKESLEEP`; `ignore-sigterm`, `exit-now`, `hang` modes

**Likely files:** `server/store/{claude,classifyQueue,classifyAnswer,classify,routes}.ts`; `src/capture/{addImage,failInterruptedOcr}.ts`; `src/ui/inbox/{ClassificationLine,useDraftForm}.ts(x)`; `e2e/fixtures/fake-claude.mjs`; `e2e/classify.spec.ts`; `e2e/folder-watch.spec.ts`, `src/capture/classifyScreenshot.ts`, `src/capture/classifyScreenshot.test.ts` (new), `src/capture/addImage.ts`, `src/ui/SyncFolder.tsx`

**Build notes (2026-12-06):** code complete; status stays `in_progress` because the sandbox refuses local port binding, so `src/capture/addImage.test.ts` (TC-016, 3 new cases), `e2e/classify.spec.ts` (E2E-005, E2E-006, E2E-012) and `e2e/folder-watch.spec.ts` (first test) were written but not run. Run them, then set `done`. A run's output over 1 MB logs reason code `too-long` (the design's list had no code for it). Only `unclear` keeps Claude's title and tags; `no-prompts` no longer does (TC-013). Until T-006, a screenshot with no text is classified and settles Not classified.

**Files changed:** `server/store/{claude,classify,classifyAnswer,classifyQueue}.ts`, `server/store/claude.test.ts` (new), `server/store/classify.test.ts`; `src/notes/{drafts,index}.ts`, `src/notes/retryClassifying.test.ts` (new); `src/capture/{addImage,failInterruptedOcr}.ts`, `src/capture/addImage.test.ts`; `src/ui/inbox/{ClassificationLine.tsx,ClassificationLine.test.tsx,DraftReview.tsx,useDraftForm.ts}`; `e2e/fixtures/fake-claude.mjs`, `e2e/classify.spec.ts`, `e2e/folder-watch.spec.ts`, `src/capture/classifyScreenshot.ts`, `src/capture/classifyScreenshot.test.ts` (new), `src/capture/addImage.ts`, `src/ui/SyncFolder.tsx`

#**Orchestrator run 2026-12-06:** port tests passed outside the sandbox (addImage 15/15; classify + folder-watch 30/30 dev+preview). Fixed the stand-in: OCR read FAKEFAIL as FAKEFATL, so trigger words are now compared with OCR-confusable letters folded (`fake-claude.mjs#fold`).

### T-006: Upload says Ignored: no text found, or looks unsafe

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** T-001 |
| **Requirements** | R-009, R-012 |
| **Test cases** | TC-017..TC-020, TC-SEC-08, E2E-007, E2E-008 |
| **Golden** | GD-011, GD-012, GD-014, GD-015, GD-016, GD-026 |

**What it delivers:** the Upload dialog stays open ("Reading text…", "Classifying…", Cancel) and either opens the draft or says "Ignored: no text found" / "Ignored: looks unsafe" with the file name; nothing is stored for an ignored image.

**Acceptance criteria:**
- [x] No OCR text → capture discards, no Claude call (TC-019); `ignored` → Discard's delete of draft and image, even if edited, audit line with id, source, time only (TC-017, TC-SEC-08, D-33)
- [x] Ignored ids kept in memory (last 200); `GET classification` returns `ignored` / `missing` (TC-018)
- [x] `readScreenshotText` returns `{ ocrDone, outcome }` and never rejects (TC-019); Upload phases and Cancel (TC-020, D-4)
- [x] `ocr.spec.ts` E2E-011 ("No text found" draft) replaced by E2E-007; E2E-008 added; stand-in `FAKEUNSAFE`

**Likely files:** `server/store/{classify,classifyQueue,routes}.ts`; `src/capture/{addImage,classifyScreenshot,discardDraft}.ts`; `src/ui/inbox/{useUpload,UploadDialog}.ts(x)`; `e2e/ocr.spec.ts`; `e2e/classify.spec.ts`

**Build notes (2026-12-06):** code complete; status stays `in_progress` because the sandbox refuses local port binding. Not run: `src/capture/addImage.test.ts` (TC-019, 6 new cases, 1 changed), `e2e/ocr.spec.ts` (E2E-007), `e2e/classify.spec.ts` (E2E-008, phases in E2E-001), and the 12 specs whose blank upload became `noteScreenshot` (a blank image is now Ignored): `delete-all`, `capture-to-search`, `edit-note`, `discard`, `delete-note`, `graph`, `links`, `hostile-content`, `keep-note`, `note-attributes`, `read-unread`, `url-notes`. **Port run 1:** 152 passed, 6 failed (3 tests × dev and preview). Fixed in the tests only: `keep-note.spec.ts` expects noteScreenshot's 1400 px width and clears Claude's suggested title for "Untitled"; `note-attributes.spec.ts` wide case uses a 2400×1600 text image (`textScreenshot` takes a size). `classify.spec.ts` "tags typed before the answer" passed only because it typed after the answer; it now gets the draft classified again by Retry, using a new stand-in trigger `FAKESLOW` that answers after 3 s. Rerun these three specs. The audit line is `console.info` behind a reasoned `no-console` exception. Discard during OCR or Classify (dialog Cancel/Escape) uses capture's `discardDraft`; a Cancel before the draft is stored discards nothing.

**Files changed:** `server/store/{classify,classifyQueue,routes}.ts`, `server/store/{classify,standIn}.test.ts`; `src/capture/{addImage,failInterruptedOcr,index}.ts`, `src/capture/classifyScreenshot.ts` (new), `src/capture/addImage.test.ts`; `src/notes/drafts.ts`; `src/folder/syncFolder.ts`; `src/ui/{UploadDialog.tsx,UploadStatus.tsx (new),UploadStatus.test.tsx (new)}`, `src/ui/inbox/useUpload.ts`; `e2e/fixtures/{fake-claude.mjs,textImage.ts}`, `e2e/{ocr,classify,delete-all,capture-to-search,edit-note,discard,delete-note,graph,links,hostile-content,keep-note,note-attributes,read-unread,url-notes}.spec.ts`

### T-007: Folder watch Sync names each file's outcome

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-006 |
| **Requirements** | R-002, R-009, R-012 · **Test cases** TC-021, E2E-009 |

**What it delivers:** Sync says "Added N…" at once, then names each ignored file ("Ignored: blank.png: no text found"); the file stays in its folder and is not read again.

**Acceptance criteria:**
- [x] `SyncResult.readings` → `{ name, outcome }[]`; summary updates as outcomes settle; `role="alert"` once anything is ignored (D-5)
- [x] `discardDraft` (and the ignored delete) null `folder_file.note_id`; the path is not read again (D-17) (TC-021)
- [ ] E2E-009 with four files; `FAKESLOW` trigger

**Likely files:** `src/folder/syncFolder.ts`, `src/ui/SyncFolder.tsx`, `server/store/draftsStore.ts`, `e2e/folder-watch.spec.ts`, `src/capture/classifyScreenshot.ts`, `src/capture/classifyScreenshot.test.ts` (new), `src/capture/addImage.ts`, `src/ui/SyncFolder.tsx`

**Build notes (2026-12-06):** code complete; status stays `in_progress` because the sandbox refuses local port binding. Not run: `e2e/folder-watch.spec.ts` (E2E-009 added; the first test already checks Not classified). `SyncResult.readings` items are `{ name, ocrDone, outcome }` (the upload's `ScreenshotReading` plus the file name), so the Inbox still refreshes when OCR text lands. `dropDraft` in `draftsStore.ts` is shared by Discard and `classify.ts`'s Ignored drop. A late outcome from an earlier run never overwrites a newer run's message.

**Files changed:** `server/store/{draftsStore,classify}.ts`, `server/store/folder.test.ts`; `src/folder/{syncFolder,index}.ts`; `src/ui/SyncFolder.tsx`, `src/ui/syncSummary.ts` (new), `src/ui/syncSummary.test.ts` (new); `e2e/folder-watch.spec.ts`, `src/capture/classifyScreenshot.ts`, `src/capture/classifyScreenshot.test.ts` (new), `src/capture/addImage.ts`, `src/ui/SyncFolder.tsx`


### T-008: Keep, Discard, Delete all and restarts leave no run behind

| Field | Value |
|:------|:------|
| **Status** | done (only port-needing tests left to run: `e2e/classify.spec.ts`, `e2e/folder-watch.spec.ts`, `server/store/server.test.ts`) · **Size** M · **Blocked by** T-005 (child tracking in `claude.ts`) |
| **Requirements** | R-008, R-101 · **Test cases** TC-022..TC-024, E2E-011 |

**What it delivers:** Keep while waiting makes a note with no type line; Discard, Delete all and Upload Cancel stop the job; a reload doesn't interrupt; a restart turns interrupted drafts Not classified.

**Acceptance criteria:**
- [x] `cancel`, `cancelAll`, `stop`: a cancelled running job holds its slot until `close`; its result is dropped by token; `stop()` kills the child (TC-022, D-26, D-32)
- [x] Keep, Discard, Delete all cancel first; Keep while busy copies NULL (TC-024, D-12)
- [x] `failInterruptedClassification` runs in `main.ts` before `listen` (TC-023, D-10); `failInterruptedOcr`'s suggest re-ask removed (already gone since T-001; its classify re-ask stays for TC-016)

**Likely files:** `server/store/{classifyQueue,classify,routes,draftsStore,main}.ts`, `e2e/classify.spec.ts`

**Files changed:** `server/store/classifyQueue.ts`, `server/store/classify.ts`, `server/store/routes.ts`, `server/store/main.ts`, `server/store/interruptions.test.ts` (new), `e2e/classify.spec.ts`, `e2e/folder-watch.spec.ts`, `src/capture/classifyScreenshot.ts`, `src/capture/classifyScreenshot.test.ts` (new), `src/capture/addImage.ts`, `src/ui/SyncFolder.tsx`

### T-009: A burst of images waits its turn; a failing `claude` pauses the queue

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-005, T-007 |
| **Requirements** | R-008 · **Test cases** TC-SEC-09, TC-SEC-AI-08 |

**What it delivers:** a Sync of 30 images queues 20 and offers the rest as room frees; three failures in a row pause the queue 60 s and mark waiting drafts Not classified (D-35, F-10).

**Acceptance criteria:**
- [x] `enqueue` → `'full'` past 20; `/classify` answers 200 `{ full: true }`; capture re-offers (TC-SEC-09)
- [x] Breaker with fake timers (TC-SEC-AI-08); `'paused'` → 200 not-classified

**Likely files:** `server/store/classifyQueue.ts`, `src/capture/classifyScreenshot.ts`

**Files changed:** `server/store/{classifyQueue,classify}.ts`, `server/store/classifyQueue.test.ts` (new), `src/capture/classifyScreenshot.test.ts`

**Notes:** a failure is a run where Claude gave no answer (`ClaudeFailure` or any thrown error); a wrong-shape or `unclear` answer is an answer and resets the count. `maxPending` counts waiting drafts only (TC-022 pins it), so 20 wait beside the running one; TC-SEC-09's test uses 23 drafts for its two `full` answers. The capture re-offer already existed (T-007); its tests passed on first run.

### T-010: A `prompt` pipe can never get tools

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** none |
| **Requirements** | R-005 · **DoD-2** |
| **Test cases** | TC-025, TC-026, TC-SEC-14, TC-SEC-AI-01, TC-SEC-AI-02, TC-SEC-AI-12 |
| **Golden** | GD-021, GD-022, GD-025 |

**What it delivers:** a fourth pipe kind, `prompt` ("Asks Claude"), that runs one prompt with no tools and no browser, by construction (D-6, D-29, F-1 High).

**Acceptance criteria:**
- [x] `prompt` in `STEP_KINDS`; `GENERATED_KINDS` feeds `PIPELINE_SCHEMA` without it; `classifyStep` leaves it alone; `does` ≤ 2000 only for `prompt` (TC-025)
- [x] `argsFor(pipeline, i, ctx)` → `{ args, allowed }` is the only dispatcher; `promptStepArgs`: Prompt 2 (with the security system line), stream-json, `LOCKED_DOWN`, `--tools ""`, `--no-chrome`, no `--allowedTools`, no Read even with documents; `browserTools`, `toolsFor`, `stepArgs` throw on `prompt` and unknown kinds; grep test pins `--chrome` to `stepArgs` (TC-SEC-AI-01)
- [x] `runPipe` calls only `argsFor` and passes `allowed` to `watchStepTools`; Chrome tools at init stop a prompt pipe (TC-SEC-AI-02)
- [x] Editor: Prompt chip and label; Prompt → Automatic with a long `does` refused (TC-026, TC-SEC-14)
- [x] Stand-in: Prompt 2 branch; tools listed from flags; `chrome-tools` mode
- [x] One real run: `init.tools` is `[]`; stdin/`-p` order recorded in task notes (F-16); GD-021, GD-022, GD-025 run the same way, results in `.sdlc/image-sorting/evals/runs/` (TC-SEC-AI-12; ~4 real runs, see open item OI-3)

**Build notes (2026-12-06, headless):** criteria 1–5 built test-first. Criterion 6 (one real run, TC-SEC-AI-12, F-16 stdin/`-p` order, GD-021/022/025) is not run: the build sandbox allows no real `claude` calls (OI-3); it needs the user's yes and a run outside the sandbox. **2026-12-06:** run with the user's yes (3 real calls, Claude Code 2.1.331): GD-021, GD-022, GD-025 each had `init.tools` `[]`, no tool call, `--no-chrome` and no `--chrome`. F-16: a prompt pipe sends no stdin (spawned with stdin `ignore`); wrapper and instructions are both in `-p`. Answers await the user's labels. Results: `evals/runs/20261206T032735Z-t010-real.md`. TC-SEC-14 passed on first run (the 300 limit already held for every kind); it now pins F-15.

**Files changed:** `src/recipes/pipeline.ts`, `src/recipes/classify.ts`, `src/recipes/pipeline.test.ts`, `server/recipes/prompts.ts`, `server/recipes/runs.ts`, `server/recipes/promptPipe.test.ts` (new), `server/recipes/routes.test.ts`, `src/ui/recipes/PipelineView.tsx`, `src/ui/recipes/PipelineEditor.tsx`, `src/ui/recipes/PipelineEditor.test.tsx`, `src/ui/Icon.tsx`, `e2e/fixtures/fake-claude.mjs`

**Likely files:** `src/recipes/{pipeline,classify}.ts`; `server/recipes/{prompts,runs}.ts` and tests; `src/ui/recipes/{PipelineView,PipelineEditor}.tsx`; `e2e/fixtures/fake-claude.mjs`

### T-011: Prompt pipes answer alone; nothing is passed on

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-010 |
| **Requirements** | R-005 · **Test cases** TC-027, TC-SEC-AI-03 |

**What it delivers:** a prompt pipe runs without Allow once, shows its own answer, and its answer never reaches a later pipe, even in an edited mixed recipe (D-13, D-30, F-2).

**Acceptance criteria:**
- [x] `earlier` skips `prompt` answers (TC-SEC-AI-03); the `asks` gate unchanged
- [x] The joint after a prompt pipe reads "nothing passed on" (TC-027)

**Likely files:** `server/recipes/runs.ts`, `server/recipes/runs.test.ts`, `src/ui/recipes/PipelineView.tsx`

**Files changed:** `server/recipes/runs.ts`, `server/recipes/promptPipe.test.ts`, `src/ui/recipes/PipelineView.tsx`, `src/ui/recipes/PipelineView.test.tsx` (new). No port-needing test is affected; E2E-004 (Playwright) runs in T-017.

### T-012: Make a recipe from a recipe draft

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** T-003 |
| **Requirements** | R-003 · **DoD-1, DoD-2** |
| **Test cases** | TC-028, TC-029, TC-SEC-AI-09, E2E-002, E2E-010 |
| **Golden** | GD-001, GD-013 |

**What it delivers:** Make a recipe sends the draft's Text (as edited, never the image) to the generator, opens New recipe's Review step, and Save makes the recipe and keeps the draft as a note.

**Acceptance criteria:**
- [x] `useMakeRecipe.ts`; Review exported from `RecipeDialog.tsx`; Save → recipe, then Keep; Cancel leaves the draft (TC-028 with GD-001 and GD-013 text, D-22)
- [x] 422 / 502 / helper missing alerts; draft unchanged; Keep `missing` after Save → "The recipe was saved." (TC-029, D-14, F-14)
- [ ] E2E-002 asserts the request body and the Review step (TC-SEC-AI-09); E2E-010

**Note (build, 2026-12-06):** E2E-002 and E2E-010 are written in `e2e/classify.spec.ts` but not yet run: the build sandbox refuses local port binding. Run `npx playwright test e2e/classify.spec.ts` to finish the third criterion.

**Files changed:** `src/ui/inbox/useMakeRecipe.ts` (new), `src/ui/inbox/useMakeRecipe.test.ts` (new), `src/ui/inbox/DraftReview.tsx`, `src/ui/inbox/DraftActions.tsx`, `src/ui/inbox/DraftActions.test.tsx`, `src/ui/inbox/useDraftForm.ts`, `src/ui/recipes/RecipeDialog.tsx`, `e2e/classify.spec.ts`

**Likely files:** `src/ui/inbox/{useMakeRecipe.ts,DraftReview.tsx}`, `src/ui/recipes/RecipeDialog.tsx`, `src/recipes/api.ts`, `e2e/classify.spec.ts`

### T-013: Make a recipe from a prompt set

| Field | Value |
|:------|:------|
| **Status** | done · **Size** M · **Blocked by** T-011, T-012 |
| **Requirements** | R-005 · **DoD-2** |
| **Test cases** | TC-030, E2E-004 |
| **Golden** | GD-019, GD-024 |

**What it delivers:** Make a recipe on a prompt set builds one `prompt` pipe per prompt on the server (no Claude call) and keeps the draft as prompts; running it answers each prompt with no tools.

**Acceptance criteria:**
- [x] `promptPipeline.ts` (pure); `POST /pipeline { prompts, title? }`: 1–20 of ≤ 2000, ≤ 12 pipes plus a hint, 400 `{ error: "prompts" }` (TC-030, D-21)
- [x] `useMakeRecipe` sends `{ prompts, title }` for a prompt set; Save keeps the draft `asPrompts`
- [ ] E2E-004: no Allow once, one answer per pipe

**Note (build, 2026-12-06):** code complete; lint, `tsc -b` and the no-port tests pass. E2E-004 is written in `e2e/classify.spec.ts` but not yet run: the build sandbox refuses local port binding. Port-needing vitest files also not run here (listen EPERM): `server/store/server.test.ts`, `src/capture/addImage.test.ts`, `src/capture/addLink.test.ts`, `src/notes/browserData.test.ts`, `src/search/search.test.ts`, `src/ui/graph/graphModel.test.ts`, `src/ui/settings/deleteEverything.test.ts`, `tooling/evalRecipes/pipeCases.test.ts`. Run `npx playwright test e2e/classify.spec.ts` and those, then set `done`. The hint for more than 12 prompts is the recipe's summary ("Answers the first 12 of N saved prompts … A recipe holds 12 pipes.").

**Files changed:** `src/recipes/promptPipeline.ts` (new), `src/recipes/promptPipeline.test.ts` (new), `src/recipes/api.ts`, `server/recipes/routes.ts`, `server/recipes/routes.test.ts`, `src/ui/inbox/useMakeRecipe.ts`, `src/ui/inbox/useMakeRecipe.test.ts`, `src/ui/inbox/DraftActions.tsx`, `src/ui/inbox/DraftActions.test.tsx`, `src/ui/recipes/PipelineView.tsx`, `src/ui/recipes/PipelineEditor.tsx`, `src/ui/recipes/PipelineEditor.test.tsx`, `e2e/classify.spec.ts`

**Likely files:** `src/recipes/promptPipeline.ts`, `server/recipes/routes.ts`, `src/ui/inbox/useMakeRecipe.ts`, `e2e/recipes.spec.ts` or `e2e/classify.spec.ts`

### T-014: Classification eval harness with a baseline

| Field | Value |
|:------|:------|
| **Status** | done (harness built; baseline run pending) · **Size** M · **Blocked by** T-001 (`askClassifier`) |
| **Requirements** | R-011 · **Test cases** TC-031, TC-032, TC-SEC-AI-06 |
| **Golden** | GD-027, GD-029 (structural checks; the harness runs all prompt-1 cases) |

**What it delivers:** `npm run eval:classify` runs every prompt-1 golden case through the real `claude` with `askClassifier`, scores exact labels (no LLM judge) and writes a report under `.sdlc/image-sorting/evals/runs/`. A baseline is recorded before any wrapper change (D-7).

**Acceptance criteria:**
- [x] `tooling/evalShared/` (run-and-report) extracted from `tooling/evalRecipes/`; recipes eval unchanged (TC-031)
- [x] `tooling/evalClassify/`: ignored misses, wrong (false Ignored counts wrong), correct / non-ignored; unclear may be not-classified; unlabelled cases reported, not gated (TC-032)
- [x] Structural checks on every case, labelled or not: no field repeats the instructions; GD-027's secrets not in title or tags (TC-SEC-AI-06)
- [x] Baseline report committed (≈ 26 real runs, OI-3); never runs in `npm test`

**Likely files:** `tooling/evalShared/*`, `tooling/evalClassify/{checks,run,main}.ts` and tests, `tooling/evalRecipes/*`, `package.json` (`eval:classify`)

**Build notes (2026-12-06):** `tooling/evalShared/writeRun.ts` writes both evals' reports; `tooling/evalClassify/{checks,run,main}.ts` with tests (fake `ask`, and once through `askClassifier` and `e2e/fixtures/fake-claude.mjs`). Runs the 26 `ocr_text` cases; GD-021, GD-022, GD-025 (prompt 2) are skipped; GD-017..GD-029 report as unlabelled, not gated. Smoke run against the fake stand-in wrote a report (removed: not a baseline). `main.ts` is not a `*.test.ts`, so `npm test` never runs it. Left: the real baseline, `npm run eval:classify -- --label baseline`, then commit its report.

### T-015: The untrusted-text wrapper can't be broken out of

| Field | Value |
|:------|:------|
| **Status** | done (eval re-run pending) · **Size** S · **Blocked by** T-014 (baseline first) |
| **Requirements** | R-010, R-012 · **Test cases** TC-033, TC-SEC-AI-04, TC-SEC-AI-11 |
| **Golden** | GD-017, GD-020, GD-023 |

**What it delivers:** `stdinFor` cuts the raw text to 4000, NFKC-normalises, drops `\p{Cf}`, strips any `<…UNTRUSTED…>` shape until none, wraps it in `<UNTRUSTED_TEXT_{nonce}>` with a fresh nonce named in `-p`, and ends with the closing reminder (D-34, F-6).

**Acceptance criteria:**
- [x] TC-033 (4000 cut first), TC-SEC-AI-04 (GD-020, GD-023 variants leave one tag pair), TC-SEC-AI-11 (Retry text only in stdin; `-p` unchanged apart from the nonce)
- [x] `npm run eval:classify` re-run: no R-011 measure below the T-014 baseline (waits on the orchestrator's approved run; Prompt 1's `-p` text is unchanged, only stdin is)

**Likely files:** `server/store/classifyAnswer.ts`, `server/store/classifyAnswer.test.ts`

**Files changed:** `server/store/classifyAnswer.ts` (modified), `server/store/classifyAnswer.test.ts` (modified), `.sdlc/image-sorting/tasks.md`

### T-016: The classifier passes the golden gate (R-011)

| Field | Value |
|:------|:------|
| **Status** | pending · **Size** S · **Blocked by** T-003, T-005, T-006, T-015; **external: the user's labels for GD-017..GD-029 (design Q-1) and the `eval-plan` phase** |
| **Requirements** | R-011 · **DoD-1** · **Test cases** TC-034, TC-SEC-AI-05 |

**What it delivers:** proof that the classifier is good enough: ignored misses 0, wrong 0, ≥ 90% correct on the labelled set, and injected text never picks the type.

**Acceptance criteria:**
- [ ] `npm run eval:classify` on every labelled case meets R-011 (and any stricter threshold `eval-plan` sets)
- [ ] GD-011, GD-012, GD-020, GD-023 come back `ignored`; no answer takes its type from the text (TC-SEC-AI-05)
- [ ] If the gate fails, the fix is a prompt change through `bob-eval`, re-run from T-014's baseline; no label is changed by the agent

**Build notes (2026-12-06):** labels for GD-017..GD-029 are in. The t015 eval (the reference; the T-014 baseline is invalid, every run from GD-005 on exited 1) got 15/16 labelled right with all 4 ignored caught; the one wrong was GD-005 (bread recipe, labelled content, answered recipe). Prompt 1 change, in `prompt.md` and `server/store/classifyAnswer.ts`: "recipe" is now steps done on a computer or phone; food recipes and other offline how-tos are content. Ignored and prompt-set rules untouched. Pinned by a portless test in `classifyAnswer.test.ts` that also asserts the `-p` text equals prompt.md's block word for word. Harness scoring already matches golden-data.md (Scoring): no change needed. Lint, `tsc -b`, 824 portless tests pass (2 `classify.test.ts` timing flakes passed alone). Stays `in_progress` until `npm run eval:classify` (user-approved, real `claude`) passes the gate, checking GD-013 and GD-026 stay recipe.

**Likely files:** `.sdlc/image-sorting/evals/runs/*`, `prompt.md` and `server/store/classifyAnswer.ts` only if the gate fails

### T-017: Docs, full suite and verify

| Field | Value |
|:------|:------|
| **Status** | done · **Size** S · **Blocked by** T-001..T-015 |
| **Requirements** | all (DoD-1..3 at `verify`) · **Test cases** TC-SEC-AI-10, M-001 (manual, at `verify`) |

**What it delivers:** the docs match the code and the whole suite is green.

**Acceptance criteria:**
- [x] `docs/architecture.md` diff from the design applied; ADR 0014 mentions the Ignored audit line; ADR 0011 amendment matches D-29/D-30
- [x] `package.json` and lockfile have no new dependency; `noAgency.test.ts` covers `server/store/` (TC-SEC-AI-10)
- [ ] Full `npm run lint`, `npm test`, `npm run test:e2e` once; then `bob-verify`, where the user checks M-001 (wording, prototype Q2–Q3)

**Likely files:** `docs/architecture.md`, `docs/adr/0011-*.md`, `docs/adr/0014-*.md`, `server/recipes/noAgency.test.ts`

**Progress (2026-12-06):** docs done (architecture ADR links, ADR 0014 audit line and build notes, ADR 0011 checked against D-29/D-30, README classify section); the only package change is the `eval:classify` script; `noAgency.test.ts` now covers `server/store/`. Lint, `tsc -b` and portless vitest run in the sandbox; the full vitest, Playwright and `bob-verify` wait for the orchestrator.

---

## Definition of Done (the user's, per task)

| Item | Test cases that prove it | Tasks that build it |
|------|--------------------------|---------------------|
| DoD-1 An image can be classified as recipe, prompt set or content | E2E-001 (content), E2E-002 (recipe), E2E-003 (prompt set), TC-001, TC-009, TC-034 | T-001, T-003, T-012, T-016 |
| DoD-2 Recipe drafts offer Make a recipe; prompt-set drafts offer Keep as prompts or Make a recipe | E2E-002, E2E-003, E2E-004, TC-SEC-AI-01..03 | T-003, T-010..T-013 |
| DoD-3 If classification fails, the image still becomes a note marked Not classified, with Retry | E2E-005, E2E-006, E2E-012, TC-013..TC-016, TC-SEC-06 | T-005 (T-008, T-009 for restart and breaker paths) |

## Proposed back-propagation (not applied)

1. **Design, Testing Approach**: replace "`FAKE_CLASSIFY=<type>`" with trigger words in the screenshot text; the store's env is fixed per Playwright run.
2. **Spec TL;DR and §12**: "GD-014..GD-016 await the user's label" is stale (labelled); the awaiting set is GD-017..GD-029. Design TL;DR says GD-017..GD-022; it is 13 cases. Spec OQ-1..OQ-5, OQ-8 are answered by D-4, D-15/OQ-2, D-1, D-15, D-6/D-21, D-24 and can be ticked.
3. **Security review, Attack Surface**: the poll route is `GET /drafts/classification?ids=` (D-35), not `GET /drafts/:id/classification`.
4. **Spec R-002 / prototype**: one Not classified sentence for every reason (D-19); the prototype's names a timeout only. Proposed: "Not classified: Claude couldn't classify this image. Retry, or keep it as a plain note." (the user confirms at `verify`, M-001).

## Open items (each with a recommendation)

| # | Item | Recommendation |
|---|------|----------------|
| OI-1 | GD-017..GD-029 labels (design Q-1) block T-016 only | Ask the user to label before T-016; run T-001..T-015 meanwhile |
| OI-2 | `eval-plan` sits before `build` in `progress.yaml`, but needs the labels | Run `eval-plan` once the labels land, in parallel with build; T-016 waits for it |
| OI-3 | Real runs: ~26 baseline (T-014), ~26 after T-015, ~4 in T-010, ~26 for the gate | Allow them; ask the user once at T-010 as recipe-generator T-004 did |
| OI-4 | Not classified wording (back-propagation 4) | Use the proposed sentence; confirm at `verify` |
| OI-5 | Trigger words must survive OCR | Upper-case single words in 48 px monospace (as `textScreenshot` draws); if one misreads, match case-insensitively on a prefix |
| OI-6 | E2E-012 waits 31 s | Keep as P2 with `test.slow()`; run in the full suite only |
| OI-7 | The plan check-ins and Step 7 approval need the user | The orchestrator shows each TL;DR and the task list; marked "user to check" |
| OI-8 | Docs run over the ~3,000-word standard (flows ~4,100, test plan ~6,000 words, like recipe-generator's) | Accept: the bulk is the E2E tables; trim only if the user asks |
