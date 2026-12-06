# Merge origin/main into feature/image-classification, 2026-12-06

**Why it conflicted:** main took in #32 PDF ingest (PR #37) and #33 repo Q&A (PRs #38 and #48). Both touched the store server, the Claude runner, the upload flow and the privacy notice.

## Conflicts (20 files)

| File | Kind | Resolution |
|---|---|---|
| server/store/claude.ts | content | Combined. Every run gets main's lock-down flags (`lockedDown`, no doubled flags) and a fresh temp folder, unless the caller brings its own folder (the classify queue does). It keeps ours: `ClaudeOptions`, `ClaudeFailure` reasons, SIGKILL timeout and abort, stderr never read. |
| server/store/claude.test.ts | add/add | Ours kept. Main's runner tests moved to claudeRunner.test.ts, using `classifyArgs` instead of the removed `suggest.ts`, and the `ClaudeFailure` message. |
| server/store/server.ts, server.test.ts, refused.test.ts | content | **User's decision ("Main's rule")**: main's guard. It refuses another page by Origin and Sec-Fetch-Site, requires JSON or a PDF on writes, and answers header-less clients (OQ-P6). Our guard tests now expect "Not from this app." and the header-less answer. `handle` was split (`answerRoute`) to stay under the complexity limit. Our `sameOrigin` import from the recipes server is gone (closes review #6's import). |
| server/store/schema.ts, database.ts | content | Kept both: our draft and note classification columns, and main's `pdf_document`. Migrations run main's `allowEveryNoteSource` and our `allowFolderFileWithoutNote`. |
| server/store/main.ts | content | Kept both: the start fails interrupted classifications and PDFs and sweeps temp folders; stop halts the classify queue and kills Docling. |
| server/store/notesStore.ts, src/notes/types.ts, index.ts | content | Kept both: classification and prompts, plus pdfStatus and textTrimmed. |
| src/ui/inbox/useUpload.ts, UploadDialog.tsx | content | Combined. A PDF goes main's way and opens its note; an image waits for classification and can be Cancelled or Ignored. The title is "Upload a screenshot or PDF". |
| src/ui/App.tsx, privacyNotice.ts, e2e/url-notes.spec.ts, src/ui/repos/RepoAnswerView.test.tsx | content | The notice lives in privacyNotice.ts and joins both texts: classification plus PDFs and repos. Tests updated to the joined text. |
| e2e/fixtures/fake-claude.mjs | content | Kept all callers: prompt pipe, repo question, recipe, PDF Ask, classification. Main's `COMMONPLACE_CLAUDE_LOG` also logs classification runs. |
| src/ui/app.css | content | Kept both: prompt blocks and PDF parts. |
| vite.config.ts | content | Main's form (both sides had `changeOrigin: false`). |
| .sdlc/config.yaml | content | Main's comment; smoke path is the `e2e/smoke/` folder (both specs). |
| e2e/smoke/playwright.smoke.config.ts | add/add | Ours, whose comment covers both. |
| docs/architecture.md | content | Main's pdf, pdf server, repos and repos server rows, plus our store row and classification trust row, with the ADR now 0015. |

## Semantic clashes

- **ADR 0014 used twice.** Ours was renamed 0015-claude-classifies-screenshot-text-in-a-store-server-queue.md. References in README, architecture, technical-design, tasks and security-review were updated.
- **Note table rebuild dropped classifications.** Main's migration rebuilds `note` to allow 'pdf' and copied only the columns it knew. Now `NOTE_CLASSIFICATION` runs first and the rebuild copies classification and prompts. Test: migrations.test.ts, "the note rebuild for PDFs keeps a kept screenshot's classification and prompts" (red before the fix).
- **The privacy notice was written twice.** The two texts were joined into one (above).

## Decisions by the user

- Store guard: "Main's rule (Recommended)".

## Checks

- tsc and eslint clean.
- vitest: 1286 tests, 1285 passed and 1 skipped (DELETE has no JSON body).
- Playwright: 302 of 307 passed in the full run. The 5 failures were 2 expectation changes from the merge, each failing in both the dev and preview runs (e2e/classify.spec.ts:221, url-notes.spec.ts:212), plus 1 flaky test that passed on rerun. After fixing the two, classify and url-notes ran 46 of 46.

## Left for later

- classifyAnswer.ts still copies `LOCKED_DOWN`. The store's claude.ts now exports the same flags, so the copy could be removed.
