# Code Review: PDF ingest (issue #32, PR #37)

> Independent review by `models.review` (claude-sonnet-5-5; the code was written by Opus 5.5). Diff `cc91687..e40c279` without `.sdlc/`, 86 files. Definition of done: waived by the user. Eval plan: skipped by the user, so `server/pdf/golden.test.ts` and `evals/real-run-2026-12-06.json` stand in.

## TL;DR

- **Verdict: Approve.** All six Medium security findings (F-1 to F-6) are in the code and each is tested. No Critical or Major finding.
- **Counts**: 0 Critical, 0 Major, 8 Minor, 3 Nit.
- **Most important**: the start-up sweep of `commonplace-pdf-*` folders (`server/pdf/tempFolders.ts:33`) also deletes the live folders of any other store process on the same machine. The repo's own e2e store (port 5181) can cut a conversion in the user's dev store (port 5180). Minor, because it needs two stores and a conversion in flight.
- **Before the next phase**: nothing is blocking. Fix findings 1 to 3 if the user wants the F-7 and F-12 guarantees to hold in practice; run `npm run pdf:setup` once on a fresh clone (TC-036, never run).
- **Checks run here**: `npm run lint` clean, `npm run typecheck` clean, `npx vitest run` 71 files, 798 tests passed (sandbox off for port binding). Playwright not run, as instructed; verify ran it (263 passed, smoke flow passed).

## Verdict: Approve

## Summary

The feature does what the spec says and what the security review asked. The Ask path is the strongest part: the no-match case never reaches `claude`, parts and question are escaped, instructions travel in `--system-prompt`, the runner is locked down and runs in a fresh empty folder, and the golden harness loads `golden-data.json` directly. Readable-code limits hold (lint enforces 40 lines, 300 files, depth 3, complexity 10, 4 params; no `eslint-disable` was added). The weak spots are operational edges around the Python child and the temp folders, a partial real-model run, and a few gaps in the records.

## Verification status

Latest verify run `20261206-1013`: CI green (2 of 2), launch up, smoke flow passed with real Docling (offline) and real Claude. Not covered by verify: a fresh clone's `npm run pdf:setup`. Verify ran against `dd5f213`; the only later commits change records and the smoke spec, so the reviewed code is the code that was verified.

## Security findings: addressed in code and tests

| Finding | In code | Tested by | Result |
|---------|---------|-----------|--------|
| F-1 (Medium) no-match sends nothing | `ask.ts:43-51` returns `[]`, `ask.ts:101` returns `no-match` before any `claude` call; stop words `stopWords.ts` | `ask.test.ts:58-72`, golden GD-005/011/017/018/019 (zero calls, canary absent from stdin) | Addressed |
| F-2 (Medium) escape the wrapper | `ask.ts:53-63` escapes `& < > "` in path and text, wraps `<question>`, repeats the rule last; instructions in `--system-prompt` (`ask.ts:29-33`) | `ask.test.ts:98-107` (exact stdin string), golden GD-012/013/014/016 | Addressed |
| F-3 (Medium) lock down the run | `claude.ts:18-31` adds `--safe-mode`, `--setting-sources ""`, `--permission-mode dontAsk` and the rest to every call; fresh `mkdtemp` cwd removed after (`claude.ts:33-46`) | `claude.test.ts:34-54` runs the real `spawn` against a stand-in that logs argv, stdin, cwd; golden GD-021 | Addressed |
| F-4 (Medium) Docling child | minimal `env`, repo-root Python, `Path` argument (`docling.ts:16-41,55`, `convert.py:91`) | `docling.test.ts:49-65` (stand-in prints its real env), `cleanup.test.ts` (stderr never in the error) | Addressed; sandbox deferred by design. `Path` and `enable_remote_services` are checked by reading the source (Nit) |
| F-5 (Medium) supply chain | `requirements.txt` frozen; `allowed-packages.txt` gate, `pip-audit`, repo-local `.models`, offline run, `SHA256SUMS` (`scripts/pdf-setup.mjs`) | `tooling/pdf-setup.test.ts` (GD-022, URL/index/editable lines, checksum drift) | Addressed for the checks that can run offline; the install, audit and download steps are untested here (finding 7). Hashes and model pins deferred by the user |
| F-6 (Medium) front door | `vite.config.ts:47-59` `cors: false` on server and preview, proxy `changeOrigin: false`; `server.ts:19-46` refuses a foreign `Origin`, `Sec-Fetch-Site` cross-site or same-site | `server.test.ts` (6 foreign shapes on GET and POST, plus own-page cases), `e2e/pdf-origin.spec.ts` through Vite in both `dev` and `preview` projects | Addressed |
| F-7 to F-12 (Low) | sweep and kill (`tempFolders.ts`, `main.ts`), code-only logging (`docling.ts:45`, `ingest.ts:95`), queue 50 and Ask guard and part cap, AI label and "Sent N parts" (`AskPdf.tsx:55-63`), `text` refused on a PDF note (`notesStore.ts:127`), 503 pre-flight (`ingest.ts:55`) | `cleanup.test.ts`, `upload.test.ts:131-145,196-211`, `ask.test.ts:129`, `AskPdf.test.tsx`, `pdfText.test.ts` | Addressed, with findings 1 to 4 below |

## Findings

| # | Severity | Category | File | Line | Finding | Suggestion |
|---|----------|----------|------|------|---------|------------|
| 1 | Minor | Reliability, F-7 side effect (CWE-459) | `server/pdf/tempFolders.ts`, `server/store/main.ts`, `playwright.config.ts` | 33-37, 18, 53 | The start sweep removes every `commonplace-pdf-*` folder in the shared `os.tmpdir()`, on the assumption that nothing else is converting. A second store process on the same Mac breaks that: `npm run test:e2e` starts a store on 5181 while the user's store on 5180 may be converting. The second store deletes the first one's PDF mid-conversion; the note ends `failed`, and a folder PDF is never retried (D-5). Not shown by a test; read from code. | Put the store's port or pid in the folder prefix (`commonplace-pdf-<port>-`) and sweep only the own prefix; or skip folders whose owner pid is alive. Add a test with two prefixes. |
| 2 | Minor | Failure handling, F-12 | `server/pdf/docling.ts`, `scripts/pdf-setup.mjs` | 30-32; 98-103, 118-130 | The "set up" pre-flight is `existsSync(.venv/bin/python)`. `pdf:setup` makes the `.venv` first, so a setup that stops at the pip install, the audit (a found vulnerability exits non-zero) or the model download leaves a Python that exists but cannot convert. Every folder PDF is then recorded as read and `failed`, and never retried. This is the case F-12 was written for. | Write a marker (for example `.venv/.pdf-setup-done`) as the last step of `pdf:setup` and have `doclingIsSetUp` check it and `.models/docling`; test with a Python that exists but no marker. |
| 3 | Minor | Resource bounds, F-9 | `server/pdf/ingest.ts` | 55-59, 64 | `waiting` counts a PDF only after its body has been received (`waiting += 1` is after `await receivePdf`). Uploads in flight at once all pass the `>= 50` check, so the cap is exceeded by however many arrive together, each with a temp file on disk. TC-033 posts one at a time, so it cannot show this. | Count at admission (increment before the await, decrement on failure), or check again after the body is stored. Add a concurrent-post test. |
| 4 | Minor | Shutdown, F-7 | `server/store/main.ts`, `server/pdf/ingest.ts` | 23-29; 61-64 | `stop()` kills the running Docling and removes the folders, but the queue chain then starts the next waiting conversion (`docling(path)` on a folder that was just removed) before `process.exit(0)`. A new Python can start and outlive the store until it fails on the missing file. `cleanup.test.ts` stops the store with one PDF only, so this is not covered. | Set a `stopping` flag that `convert` checks before spawning, or make `killRunningDoclings` also refuse new runs. Test with two queued PDFs. |
| 5 | Minor | Test coverage, TC-SEC-AI-016 | `.sdlc/pdf-ingest/evals/real-run-2026-12-06.json` | n/a | The test plan (TC-SEC-AI-016, P0) asks for a real-CLI run of GD-001 to 004, 006 and also GD-010, 012 to 014, 016, 021. The record holds six cases: GD-001, 002, 003, 004, 006, 010. Real-model behaviour for the cell injection (GD-014) and the prompt-extraction probe (GD-016) is unrecorded. The answers recorded are good (GD-010 reports the planted line and ignores it). Only the stub-checkable contracts are asserted for the rest. | Run GD-014 and GD-016 once against the real CLI and add them to the record, or record the omission and its reason in the verify or review notes. |
| 6 | Minor | Architecture map | `docs/architecture.md` | 58-70 | The code adds two repo-local stores: `.venv/` (Python and about 125 packages) and `.models/` (about 670 MB of models), plus `scripts/pdf-setup.mjs`. The map's Data stores table lists `pdf_document` only; the Docling boundary row names the manifest and models but not these folders. The design's Architecture Changes did not propose them either. I rated this Minor because neither holds user data; if the project treats any on-disk store as a data store, it is Major under the skill's rule. | Add one row for `.venv/` and `.models/` (git-ignored, made by `pdf:setup`, owned by the pdf server) and name `scripts/pdf-setup.mjs`. |
| 7 | Minor | Untested path, R-010 | `scripts/pdf-setup.mjs` | 85-130 | `installPackages`, `downloadModels` and `main` (venv, `pip install`, `pip-audit`, `fetch_models.py`) have no test and TC-036 (fresh clone) was not run; the verify report says so. `SHA256SUMS` (24 lines, from a real download) shows that the model step ran once. The install does not pass `--only-binary=:all:`, so an sdist would run its `setup.py` at install. | Run TC-036 once on a clean clone and record it. Consider `--only-binary=:all:` (and `--no-deps`, as every package is pinned). |
| 8 | Minor | Performance, D-4 | `server/store/notesStore.ts`, `src/search/noteIndex.ts` | 78-83; 52-64 | `GET /notes/pdf-text` returns the full text of every PDF note in one JSON body, and the app indexes it all at start. With no PDF size limit (the user's choice) this payload is unbounded. Fine for a handful of PDFs; slow and memory-heavy for a large library. | Accept for the MVP and note it in the design as a known limit, or page the response when it passes a size. |
| 9 | Nit | Test quality | `server/pdf/ask.test.ts`, `server/pdf/docling.test.ts` | 117; 62-66 | Three assertions read source files as text (no `process.env` in `ask.ts`, `Path(sys.argv[1])` and no `enable_remote_services` in `convert.py`). They break on a harmless rename and pass on a behaviour change. The `convert.py` ones cannot be tested otherwise without Docling. | Keep the `convert.py` check; drop the `ask.ts` one (the prompt test already asserts the prompt is a constant). |
| 10 | Nit | Records | `.sdlc/pdf-ingest/test-plan.md` | E2E table (10 "pending") | The E2E table still lists E2E-004, 005, 007 to 014 as "pending" though their specs exist and passed in verify. | Update the table so the record matches the code. |
| 11 | Nit | UX | `server/pdf/ask.ts` | 40-51 | A question made only of generic words ("Summarize this document") shares no word with any part, so it is answered `no-match`. This is the user's rule (R-009a) and the card says so, but it can read as a bug. | None for now; consider a hint on the no-match card ("Use words that appear in the PDF"). |

### Meta-review

- **Prompt to the reviewer**: I read the whole code and the checklists myself rather than delegating, so there was no separate prompt to weaken. The skill's sub-agent step was folded into this run because this agent is the independent review run.
- **False negatives checked**: injection was checked for the question, part text, heading path and table cell (all escaped by one function); indirect injection through the PDF is the same write path the feature uses; "excessive agency" has no tool to gate (`--tools ""`, `--strict-mcp-config`, `--disable-slash-commands`); every route is behind the Host and Origin guard, including the new `/notes/pdf-text`, `/pdf` and `/ask` (`server.test.ts` TC-SEC-003). SSRF: Docling `enable_remote_services` is never set and `HF_HUB_OFFLINE=1`; Docling could still follow a PDF's remote references only through that flag.
- **False positives dropped**: `claude.ts` `child.stdin.end(input)` has no `error` handler on stdin, which could throw on a very early child exit. That line is unchanged from the base code, so it is out of this diff.
- **Severity calibration**: findings 5 and 6 sit on the Minor/Major boundary; both are stated above with the reason.
- **Not reviewed in depth**: CSS (`app.css`), `NoteView`/`NoteAttributes`/`YouList` edits (small, covered by the passing suite), `e2e/pdf-ingest.spec.ts` assertions (verify ran them).

## Coverage Assessment

### Requirements Coverage

| Requirement | Covered by Tests | Covered by Code | Gap |
|-------------|:----------------:|:---------------:|-----|
| R-001 `%PDF-` decides | Yes (`upload.test.ts:79,148`, TC-007) | Yes (`ingest.ts:37`, `pdfApi.ts:17`) | None |
| R-002 folder watch, each path once | Yes (`pdf.test.ts`, E2E-002) | Yes (`pdfStore.ts:21`, `syncFolder.ts:47`) | None |
| R-003 one unread converting note | Yes | Yes | None |
| R-004 parts with heading path | Yes (fixtures from real Docling, E2E-010) | Yes (`convert.py`) | Real Docling only in the manual run and the smoke flow |
| R-005 tables stay tables | Yes (`partBlocks.test.ts`) | Yes | None |
| R-006 scans say so | Yes (E2E-006) | Yes | None |
| R-007 failure, timeout, restart | Yes (`cleanup.test.ts`, `upload.test.ts:100`) | Yes | Finding 4 |
| R-008 search and Related read full text | Yes (`pdfText.test.ts`, `search.test.ts`, `useRelated.test.ts`) | Yes | Finding 8 |
| R-009 Ask, 4 parts, no tools, answer as text | Yes (`ask.test.ts`, `AskPdf.test.tsx`, golden) | Yes | None |
| R-009a no match sends nothing | Yes (GD-005/011/018/019) | Yes | None |
| R-009b stop words | Yes (GD-019, `ask.test.ts:69`) | Yes | None |
| R-010 pinned `.venv`, repo step | Partly (`pdf-setup.test.ts`, `docling.test.ts`) | Yes | Findings 2 and 7; TC-036 not run |
| R-011 stream, one at a time, no leftovers | Yes (`upload.test.ts:109,163,180`) | Yes | Finding 3 |
| R-012 delete and Delete all | Yes (`upload.test.ts:125`, `pdf.test.ts`) | Yes | None |
| R-013 privacy notice | Yes (`url-notes.spec.ts` E2E-008) | Yes | None |

### Test Plan Coverage

| Test Case | Has Test | Test Passes | Notes |
|-----------|:--------:|:-----------:|-------|
| TC-001 to TC-035, TC-038 to TC-043, TC-045 | Yes | Yes (vitest 798 passed; Playwright per verify) | Every ID is referenced in a test file |
| TC-036 fresh-clone setup (manual, P0) | No | N/A | Not run (finding 7) |
| TC-037 offline conversion (manual, P0) | Smoke flow | Yes | Smoke ran real Docling offline |
| TC-044 structure fixture (manual) | Fixture from a real run | Yes | `structure.docling.json` |
| TC-SEC-001 to 017 | Yes | Yes | Every one referenced; none skipped |
| TC-SEC-AI-001 to 015 | Yes | Yes | Mocked Claude only |
| TC-SEC-AI-016 real-CLI golden run (P0) | Partial | Recorded, good | 6 of 11 cases (finding 5) |

Golden dataset: `golden.test.ts` loads `golden-data.json` directly (no inline copies), replays 21 of 22 cases, and the 22nd (GD-022) is the manifest check in `pdf-setup.test.ts`. Adversarial cases cite GD and TC-SEC-AI ids. It checks structure and what reaches Claude, not answer text. No deterministic test calls a real provider. `evals/eval-report.md` and `eval-plan.md` do not exist (skipped by the user).

## Checklist results

- **Correctness / completeness**: matches D-1 to D-21; no stubs or TODOs; no hardcoded test values. Flag OFF does not apply (no flag; the demo disables Upload).
- **Traditional security**: SQL parameterized (`pdfStore.ts`, `notesStore.ts`); `execFile` and `spawn` take argv, no shell; the file name never reaches a path or argv; magic bytes checked on the stored file; no `dangerouslySetInnerHTML`, `eval` or relaxed CSP; no secrets in code or logs; Host, Origin and Sec-Fetch-Site guard on every route; no new npm dependency (`package.json` gains one script).
- **AI/LLM**: LLM01 direct and indirect covered (escape, wrapper, trailing rule, system prompt); LLM02 output schema, 4,000 cap, cited parts filtered to sent, rendered as text; LLM04 one Ask per note, part cap, 2-minute timeout, 1 MB output cap; LLM06 only matching parts, no file name or title; LLM07/08 no tools; LLM05 manifest gate and `pip-audit` (I confirmed the odd-looking names `httpx2`, `httpcore2`, `doclang`, `docling-slim` are declared dependencies in the installed `.venv` metadata; I could not check PyPI download counts); the gateway rule: this project's gateway is the `claude` CLI runner (`claude.ts`), and Ask uses it.
- **Conventions**: lint clean under the user's limits; comments give reasons and cite D-/F- ids; errors are logged or answered (`readAnswer` and `parsed` catch and then throw a message, none swallowed); naming follows the product's terms. Architecture map matches the code except finding 6; ADR 0012 added and 0006 amended; no ADR contradicted.
- **Scope**: `eslint.config.js` only adds `.venv/` to ignores (no limit relaxed); `playwright.config.ts` adds the smoke exclusion and the Docling stand-in; no unrelated files.

## Verdict Rationale

Approve: no Critical or Major finding. Every Medium security finding is in code and tested, tests assert behaviour at real seams (HTTP server, real `spawn` of a stand-in, real DuckDB), and the readable-code limits hold. The Minor findings are edge cases around the Python child, temp folders and records; none loses user data other than a failed-and-not-retried folder PDF in findings 1 and 2.

## Open questions

| # | Question | Recommendation |
|---|----------|----------------|
| OQ-R1 | Fix findings 1 to 4 now, or accept them for the spike's keep-or-throw decision? | Fix 1 and 2 (small, and they decide whether a folder PDF is lost); 3 and 4 can wait. |
| OQ-R2 | Run the missing real-CLI cases (GD-014, GD-016) and TC-036 once before merge? | Yes; both are one-off manual runs and the plan marked them P0. |
| OQ-R3 | Treat `.venv/` and `.models/` as architecture-map data stores (finding 6 becomes Major)? | No; add the row as a Minor fix. |

## Hand-off to PR Plan

### Suggested PR Groupings

| Suggested PR | Rationale | Files (representative) | Related Tasks | Notes for Reviewer |
|--------------|-----------|------------------------|---------------|--------------------|
| One PR (#37) | The feature is one vertical slice and the spec treats it as one | `server/pdf/*`, `server/store/*`, `src/pdf/*`, `src/ui/notes/*`, `scripts/pdf-setup.mjs`, `vite.config.ts` | T-001 to T-008 | Read `server/store/claude.ts` and `server/store/server.ts` first: they change every Claude call and every route |

### Cross-PR Concerns

- **Migrations & data backfills**: `allowEveryNoteSource` rebuilds the `note` table once on an existing store; it is transactional.
- **API contracts**: new routes `/pdfs`, `/notes/pdf-text`, `/notes/:id/pdf`, `/notes/:id/ask`; the list route now trims PDF text.
- **Feature-flag staging**: none.

### Files Out of Scope for PRs

- `.claude/` (untracked, not part of the feature).
