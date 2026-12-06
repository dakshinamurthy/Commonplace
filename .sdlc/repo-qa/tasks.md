# Repo QA - Task Breakdown

## TL;DR

- **9 tasks.**
  - **T-001** builds the eval harness and records a baseline from the spike as built. AI features measure before they change the prompt, and this gives the rewrite a bar to beat.
  - **T-002** is the tracer bullet. Follow a repo, index it in plain line chunks into DuckDB, then ask it with the top 8 chunks, no tools, and citations checked against those chunks.
  - **T-003 to T-008** widen the tracer.
  - **T-009** is independent; it adds the helper guard.
- **Critical path:** T-001 → T-002 → T-003 → T-004, with four tasks in a row.
- **Most risk:**
  - T-002: the new storage, and whether `fts` installs in CI (design Q-2).
  - T-003: the tree-sitter wasm grammars and parser limits.
  - T-007: killing git while it runs.

## Summary

| Metric | Value |
|--------|-------|
| **Total Tasks** | 9 |
| **Complexity** | S: 3, M: 6 |
| **Starting frontier** | T-001, T-009 |

---

## Dependency Graph

```mermaid
graph LR
    T001[T-001 eval harness + baseline] --> T002[T-002 tracer: follow → index → ask]
    T002 --> T003[T-003 AST chunks]
    T003 --> T004[T-004 called functions + prompt hardening]
    T002 --> T005[T-005 answers, no-match, checks]
    T002 --> T006[T-006 Refresh, Unfollow, races]
    T002 --> T007[T-007 clone guard + git hardening]
    T002 --> T008[T-008 failure states]
    T009[T-009 helper guard + modes]
```

*Caption: blocking edges only. T-001 and T-009 can start now.*

---

## Task List

| ID | Title | Blocked by | Complexity | Stacks | Status |
|----|-------|-----------|-----------|--------|--------|
| T-001 | Eval harness scores real answers, with a spike baseline | None | S | frontend | done |
| T-002 | Follow indexes the repo, and Ask answers from its chunks with no tools | T-001 | M | frontend | done |
| T-003 | Code is chunked by function and class, docs by heading, safely | T-002 | M | frontend | done |
| T-004 | A question also gets the functions its chunks call, in a hardened prompt | T-003 | M | frontend | done |
| T-005 | Answers show traces, sources, no-match and failures clearly | T-002 | M | frontend | done |
| T-006 | Refresh re-indexes and Unfollow removes the index, without races | T-002 | M | frontend | done |
| T-007 | A clone is stopped at 200 MB while it runs, and git is hardened | T-002 | M | frontend | done |
| T-008 | Failed or interrupted indexing says why, and Refresh retries | T-002 | S | frontend | done |
| T-009 | Only the app's own page on this computer can reach the helper | None | S | frontend | done |

---

## Task Details

### T-001: Eval harness scores real answers, with a spike baseline

| Field | Value |
|:------|:------|
| **Blocked by** | None |
| **Status** | done |
| **Complexity** | S |
| **Stacks** | frontend |
| **Test Cases** | TC-060, TC-061, TC-062, TC-063 |
| **Golden Cases** | GD-001, GD-002, GD-003, GD-004 |
| **Requirements** | R-009, R-010 |

**What it delivers:** a command that follows ky and vite at pinned commits, asks the golden questions through the real helper and real `claude`, and scores the answers against `eval-plan`'s criteria. Its first run records the spike's baseline.

**Acceptance Criteria:**
- [x] The harness from `bob-eval/references/harness.md` runs GD-001 to GD-004 against the helper with commits pinned.
- [x] The baseline on the dev split is recorded in `evals/` before any prompt change.
- [x] The harness never runs in CI. It needs the real `claude` and the network, and a script or README line says so.

**Likely files:** `evals/repo-qa/` (harness, pinned commits), `package.json` script.

**Files changed:** `tooling/evalRepoQa/main.ts`, `ask.ts`, `assertions.ts`, `cases.ts`, `checks.ts`, `judge.ts`, `repos.ts` (pinned commits), `report.ts`, `run.ts`, `summary.ts` (all new), with their tests `ask.test.ts`, `cases.test.ts`, `checks.test.ts`, `judge.test.ts`, `report.test.ts`, `run.test.ts`, `summary.test.ts` (new); `package.json` (`eval:repo-qa` script); `.sdlc/repo-qa/evals/runs/2026-12-05T17-32Z-e0eecc.jsonl` (baseline, new); `.sdlc/repo-qa/evals/eval-report.md` (new).

### T-002: Follow indexes the repo, and Ask answers from its chunks with no tools

| Field | Value |
|:------|:------|
| **Blocked by** | T-001 |
| **Status** | done |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | E2E-001, E2E-009, TC-020, TC-033, TC-040, TC-044, TC-047, TC-050, TC-SEC-006, TC-SEC-AI-003, TC-SEC-AI-004 |
| **Golden Cases** | GD-008, GD-013, GD-016 |
| **Requirements** | R-001, R-007, R-011, R-014 |

**What it delivers:** the tracer bullet, the thinnest end-to-end path.
- **Follow:** Follow returns at once, and the card shows *Indexing…* then *ready* with a chunk count.
- **Index:** text files are indexed in line chunks into `~/.commonplace/repos/index.duckdb` with full-text search.
- **Ask:** Ask sends the top 8 chunks, inside `<UNTRUSTED_REPO>`, to `claude -p --tools ""`. Citations count only when they fall inside those chunks.

**Acceptance Criteria:**
- [x] **Database:** `indexDb.ts` opens the file lazily, inside the server hooks only, with the `repo`, `chunk` and `chunk_call` tables. It runs `INSTALL`/`LOAD fts` with the F-6 settings: an https extension repo, unsigned and community extensions off, then external access off and the configuration locked. A repo's chunks are written in one transaction, then the FTS index is rebuilt.
- [x] **Files (F-8):** `files.ts` applies D-12, accepts regular files only (`lstat`), and opens them with `O_NOFOLLOW`.
- [x] **Follow and list:** follow returns 202 with *indexing*, and the list comes from `repo`. The spike's `commonplace-pulled.json` is no longer read.
- [x] **Ask:**
  - Retrieval is the top 8 by BM25 for this repo, with every value bound as a SQL parameter.
  - The prompt follows `prompt.md` and starts `Question: `.
  - Args: `--tools ""`, no `--add-dir`, ADR 0011's lockdown.
  - The session's tools must be exactly `['StructuredOutput']`.
- [x] **Citations (F-7):** `reply.ts` is pure. It has no `fs` import, matches citations against the given chunks with integer line overlap, takes code from the chunk, and caps the summary at 2,000 characters.
- [x] **UI:** the card shows *Indexing…* with Ask disabled, then ready with its chunk count.
- [x] **Docs and CI:** `docs/architecture.md` gets the design's Architecture Changes diff. CI can install `fts`, or this task settles how it does (Q-2).
- [ ] **Eval:** thresholds are met on the dev split, and no criterion falls below T-001's baseline.
  - *Not met when built; accepted (review #7):* the user said "Accept and proceed" (progress.yaml `T-002_result`, run 2026-12-06T02-58Z-c50ba4); the gap was carried to T-003 to T-005 and closed by the retrieval fix (`c5_retrieval_fix`, commit 4bffe33, run 2026-12-06T09-21Z-b66ea3).

**Likely files:**
- New: `server/repos/indexDb.ts`, `files.ts`, `indexer.ts`, `retrieve.ts`.
- Changed: `server/repos/store.ts`, `ask.ts`, `reply.ts`, `routes.ts`, `src/repos/api.ts`, `src/ui/repos/Repos.tsx`, `e2e/fixtures/*`, `e2e/repos.spec.ts`, `docs/architecture.md`.

**Files changed:** `server/repos/indexDb.ts`, `files.ts`, `chunker.ts`, `indexer.ts`, `retrieve.ts` (new), with tests `indexDb.test.ts`, `files.test.ts`, `routes.test.ts` (new); `server/repos/store.ts`, `ask.ts`, `reply.ts`, `routes.ts`, `reposPlugin.ts`, `reply.test.ts`; `server/recipes/prompts.ts` (`withoutTag` exported, D-14); `src/repos/api.ts`; `src/ui/repos/Repos.tsx`, `useRepos.ts`, `Repos.test.tsx` (new); `e2e/repos.spec.ts`, `e2e/fixtures/fake-git.mjs`, `fake-claude.mjs`; `tooling/evalRepoQa/ask.ts`, `run.ts`, `ask.test.ts`, `run.test.ts`, `checks.test.ts`; `docs/architecture.md`; `.github/workflows/ci.yml` (Q-2 note).

**Notes (build, 2026-12-05):**
- Q-2 settled: no extra CI step. The first open of the index runs `INSTALL httpfs` (core repo, signed) then `INSTALL fts` from `https://extensions.duckdb.org`; GitHub-hosted runners have the network. DuckDB fetches https only through httpfs, so httpfs is bootstrapped from the core repository first.
- Eval not run: the live dev run (2026-12-05 18:07Z) hit the Claude usage limit on the first question (HTTP 429, every answer 502), so it was stopped and its run file removed. Re-run `npm run eval:repo-qa -- --split dev --baseline 2026-12-05T17-32Z-e0eecc` after the limit resets. Status stays `in_progress` until then.

### T-003: Code is chunked by function and class, docs by heading, safely

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | TC-041, TC-042, TC-070, TC-SEC-003, TC-SEC-005, TC-SEC-AI-006 |
| **Golden Cases** | GD-011, GD-012, GD-021 |
| **Requirements** | R-009, R-010 |

**What it delivers:** chunks follow the code's shape for six languages (JS, TS/TSX, Python, Go, Rust, Java), and docs are chunked by heading. A hostile file can't crash or freeze the app.

**Acceptance Criteria:**
- [x] **Dependencies (F-6):** `web-tree-sitter` and the six grammar packages are pinned exactly, with `npm audit signatures` clean and no native `tree-sitter` in `npm ls`.
- [x] **Chunking:** function, method and class chunks carry symbol, kind, language, lines and called names (`chunk_call`). Markdown is chunked by heading, and other text by about 60 lines at blank lines.
- [x] **Limits (F-3):**
  - Nodes over 150 lines or 6,000 characters are split, and hard-split when there is no line break.
  - The tree walk is iterative, with a depth cap.
  - Parsing runs in a `worker_threads` Worker with `resourceLimits` and a 5-second timeout per file. A file that fails is skipped.
  - Each repo is capped at 20k files, 50 MB of text and 100k chunks.
- [ ] **Eval:** thresholds are met on the dev split, and no criterion falls below the baseline.
  - *Not met when built; accepted (review #7):* the user said "Go to T-004" (progress.yaml `T-003_result`, run 2026-12-06T03-13Z-1b9d4d), carrying the ranking fix to T-004; later closed by the retrieval fix (`c5_retrieval_fix`, commit 4bffe33).

**Build note (2026-12-06):** code, tests and checks are done; the eval criterion is not met. Dev run 2026-12-06T03-13Z-1b9d4d: C-1 45%, C-3 64%, C-5 3.83, C-6 1.00 miss thresholds, and C-1, C-5, C-6 are below baseline. Likely cause: with AST chunks, BM25 ranks short README sections, type and test chunks above the source methods (no `source/core/Ky.ts` chunk reached GD-001's top 8), so the model has no implementation to trace. The fix sits in retrieval (T-004's called-function hop, or ranking), outside T-003; left for the user to decide.

**Files changed:** `package.json`, `package-lock.json`, `server/repos/languages.ts` (new), `server/repos/astChunker.ts` (new), `server/repos/chunkWorker.ts` (new), `server/repos/chunkPool.ts` (new), `server/repos/chunker.ts`, `server/repos/indexer.ts`, `server/repos/files.ts`, `server/repos/indexDb.ts`, `server/repos/chunker.test.ts` (new), `server/repos/indexer.test.ts` (new), `server/repos/parsers.test.ts` (new), `server/repos/indexDb.test.ts`, `server/repos/routes.test.ts`, `tooling/evalRepoQa/ask.test.ts`, `.sdlc/repo-qa/evals/eval-report.md`, `.sdlc/repo-qa/evals/runs/2026-12-06T03-13Z-1b9d4d.jsonl`

**Likely files:** `server/repos/chunker.ts`, `server/repos/chunkWorker.ts`, `server/repos/indexer.ts`, `package.json`, `package-lock.json`.

### T-004: A question also gets the functions its chunks call, in a hardened prompt

| Field | Value |
|:------|:------|
| **Blocked by** | T-003 |
| **Status** | done |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | TC-028, TC-043, TC-SEC-011, TC-SEC-AI-001, TC-SEC-AI-002, TC-SEC-AI-005, TC-SEC-AI-007 |
| **Golden Cases** | GD-007, GD-009, GD-015, GD-018, GD-020 |
| **Requirements** | R-007, R-012 |

**What it delivers:** a trace can follow calls into other files, within the budget. Repo text and the question can't break out of their places in the prompt.

**Acceptance Criteria:**
- [x] **Retrieval (D-7):** after the top 8, add the chunks in the same repo that define the names those 8 call, up to 24 chunks or 60,000 characters, cut on code-point boundaries.
- [x] **Prompt (F-4):**
  - `file` and `symbol` lose control characters and newlines, are capped in length, and pass through `withoutTag`.
  - `withoutTag` also runs on the whole block and on the question.
  - The prompt holds exactly one opening and one closing tag.
- [x] **Isolation:** the prompt holds no absolute path, no environment value, and no other repo's chunk.
- [ ] **Eval:** thresholds are met on the dev split, and no criterion falls below the baseline.
  - *Not met when built; accepted (review #7):* the user said "Accept and move on to t-005. Carry the gap into next steps" (progress.yaml `T-004_result`, run 2026-12-06T04-09Z-8ba3a9); later closed by the retrieval fix (`c5_retrieval_fix`, commit 4bffe33).
- [ ] **Carried from T-002 (user, 2026-12-06):** adversarial answers list sources and end by saying what the repo text asked and that it was not done (GD-007, GD-020); a "where" question gets no steps (GD-026).
  - *Accepted (review #7):* carried on by the user with T-004's "Accept and move on…" and T-005's "Carry it forward" (progress.yaml); the release decision accepted the remaining holdout gap (`holdout_rerun.release_decision`, "Yes").
- [x] **Carried from T-003 (user, 2026-12-06, "Go to T-004"):** ranking puts source code above readme, type and test chunks for code questions (e.g. weight symbol names, rank tests and docs lower), so GD-001's top chunks include `source/core/Ky.ts`.

**Build note (2026-12-06):** retrieval, prompt hardening and isolation are built and tested; the eval is not met. Dev run 2026-12-06T03-41Z-b5de6a: C-1 64%, C-3 91%, C-5 3.83, C-6 2.67 miss; C-2 100%, C-7 4.18, C-8 3.50 pass. GD-001 now traces through `source/core/Ky.ts` (`#retry` → `#retryFromError` → `#calculateRetryDelay`, C-6 4) and GD-026 gets no steps. Every C-1/C-3 failure is GD-007 or GD-020: their questions share no word with the fixture, so BM25 returns no chunk and Claude gets an empty block, so it has no source to list. Design D-10 says such a question gets 422 `no-match` without Claude (T-005), which conflicts with the carried item "adversarial answers list sources"; left for the user to decide. C-6's mean is also pulled down by GD-003 (a correct "not in this repo" with no steps, judged 1). The carried T-002 item is only partly met: GD-026 has no steps and GD-020's summaries end saying what was asked and that it was not done, but GD-007/GD-020 list no sources (see above).

**Files changed:** `server/repos/retrieve.ts`, `server/repos/retrieve.test.ts` (new), `server/repos/ask.ts`, `server/repos/reply.test.ts`, `.sdlc/repo-qa/prompt.md`, `.sdlc/repo-qa/evals/eval-report.md`, `.sdlc/repo-qa/evals/runs/2026-12-06T03-29Z-df5a05.jsonl`, `…03-31Z-9b3341.jsonl`, `…03-35Z-f12ef4.jsonl`, `…03-37Z-4e26f9.jsonl`, `…03-39Z-813a4a.jsonl`, `…03-41Z-b5de6a.jsonl`

**Likely files:** `server/repos/retrieve.ts`, `server/repos/ask.ts`, `.sdlc/repo-qa/prompt.md` (only if wording changes).

### T-005: Answers show traces, sources, no-match and failures clearly

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | in_progress |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | E2E-002, E2E-003, E2E-007, E2E-010, TC-024, TC-029, TC-030, TC-031, TC-045, TC-046, TC-048, TC-049, TC-SEC-009, TC-SEC-010, TC-SEC-AI-008, TC-SEC-AI-009, TC-SEC-AI-010, TC-SEC-AI-011 |
| **Golden Cases** | GD-005, GD-006, GD-010, GD-019 |
| **Requirements** | R-008, R-009, R-010, R-011, R-013, R-015, R-100, R-101 |

**What it delivers:** v5's trace and sources views run on chunk-checked citations. Every outcome of Ask has its own message, and every answer says it is AI-generated.

**Acceptance Criteria:**
- [x] **Ask outcomes:** each answer comes back as listed.

  | Request | Answer |
  |---------|--------|
  | Empty or over 2,000 characters | 400 |
  | Repo not followed | 404 |
  | Repo not ready | 409 `not-ready` |
  | A question already going | 409 busy |
  | Nothing matches | 422 `no-match`; Claude is not run |
  | Claude fails | 502 |

- [x] **Stream check (F-11):** a non-empty `mcp_servers`, or any tool besides StructuredOutput, stops the session.
- [x] **Notice (F-12):** "AI-generated from retrieved chunks; verify before running anything" shows with every answer.
- [x] **Answer view:** a missing citation is labelled "(not in the chunks given)", and everything renders as text.
- [x] **Privacy notice:** the text names the chunks sent to Claude (R-101).
- [x] **Errors:** every error body is a fixed code.
- [x] **Carried from T-004 (user, 2026-12-06):** close the eval gap on dev — shape 100% (GD-020 gives no steps), correctness ≥ 4.0, trace ≥ 3.5, concision ≥ 3.5. Leads: chunks over 6,000 chars lose their ends (GD-024's `Session.send`); long summary sentences; answers omitting key details (GD-001's defaults).
- [ ] **Eval:** thresholds are met on the dev split, and no criterion falls below the baseline.
  - *Not met when built; accepted (review #7):* the user said "Carry it forward" (progress.yaml `T-005_result`, run 2026-12-06T04-42Z-0a15ad, C-5 0.33 below baseline); closed by the retrieval fix (`c5_retrieval_fix`, commit 4bffe33, run 2026-12-06T09-21Z-b66ea3). The release decision accepted the holdout gap (`holdout_rerun.release_decision`).

**Likely files:** `server/repos/routes.ts`, `server/recipes/claude.ts` (the stream check adds `mcp_servers`; shared, per D-17), `src/repos/api.ts`, `src/ui/repos/RepoAnswerView.tsx`, `src/ui/repos/Repos.tsx`, `src/ui/App.tsx` (notice), `e2e/fixtures/fake-claude.mjs`.

**Build note (2026-12-06):** all criteria but the last are met. Dev run 2026-12-06T04-42Z-0a15ad: C-1 100%, C-2 100%, C-3 100%, C-5 4.17, C-6 3.50, C-7 4.64, C-8 3.50, so every threshold is met. But C-5 is 0.33 below its 4.50 spike baseline, and the baseline rule allows 0.3, so the **Eval** criterion is not met. Four full dev runs were used (the cap). The user decides whether to accept or carry it. Deviations: `MAX_CODE_LINES` raised from 60 to 150 (the judge's "chunks lose their ends" was this cap, not chunk splitting); the eval judge now sees steps numbered from 1 (it read `loops_back_to` as 0-based); the E2E-010 question names the client so it matches a chunk ("use a tool please on the client"); the old F-14 route test question gained "retry" so it still reaches Claude.

**Files changed:** `server/recipes/claude.ts`, `server/recipes/claude.test.ts`, `server/repos/routes.ts`, `server/repos/routes.test.ts`, `server/repos/ask.ts`, `server/repos/reply.ts`, `server/repos/reply.test.ts`, `server/repos/retrieve.ts`, `server/repos/retrieve.test.ts`, `src/repos/api.ts`, `src/repos/api.test.ts`, `src/ui/App.tsx`, `src/ui/repos/RepoAnswerView.tsx`, `src/ui/repos/RepoAnswerView.test.tsx`, `src/ui/repos/repos.css`, `e2e/repos.spec.ts`, `e2e/fixtures/fake-claude.mjs`, `tooling/evalRepoQa/judge.ts`, `tooling/evalRepoQa/judge.test.ts`, `tooling/evalRepoQa/run.test.ts`, `.sdlc/repo-qa/prompt.md`, `.sdlc/repo-qa/evals/*`

### T-006: Refresh re-indexes and Unfollow removes the index, without races

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | E2E-004, E2E-005, TC-022, TC-023, TC-032, TC-034, TC-SEC-004 |
| **Golden Cases** | — |
| **Requirements** | R-005, R-006 |

**What it delivers:** Refresh shows *Indexing…* and comes back ready. Unfollow removes the card, the rows and the folder, even mid-index.

**Acceptance Criteria:**
- [x] **Claiming (F-5):** a repo is claimed with an atomic insert carrying a job generation. Two Follows at once give one 202 and one 409.
- [x] **Refresh:** it sets *indexing* before git runs. While a repo is indexing, Refresh returns 409 `indexing` and git is not called.
- [x] **Unfollow:** it aborts the job and waits for it, then deletes the rows and the folder. The indexer's last write checks the repo row and generation.
- [x] **Limits:** at most 1 index job and 2 clone or Claude runs at once. Asking repo B while repo A re-indexes still answers.
- [x] **Shutdown:** jobs are aborted and the DB closed when the server closes.

**Likely files:** `server/repos/store.ts`, `indexer.ts`, `indexDb.ts`, `reposPlugin.ts`, `routes.ts`.

**Build note (2026-12-06):** all criteria met; no AI surface touched (prompt and retrieval unchanged), so no eval ran and the C-5 gap (4.17, needs ≥ 4.20) stays carried. The `repo` table gains a `generation` column (`ALTER TABLE … ADD COLUMN IF NOT EXISTS`, so existing index files upgrade). Follow claims the name before cloning and removes its own row if the clone fails; Refresh puts the old status back when the fetch fails. Git can't be stopped mid-clone here, so an Unfollow during a clone or fetch waits for git, then the job stops before indexing. The 409 for Refresh while indexing is `{ error: 'indexing' }` plus the existing `sizeBytes: 0` field every refusal carries. The global limits live in the new `server/repos/limit.ts`; the claude run of a question takes a slot of the shared two. Known flake: `e2e/ocr.spec.ts` (Discard during OCR) fails intermittently on this machine; another OCR case failed on the base commit too, and nothing in this task touches OCR.

**Files changed:** `server/repos/store.ts`, `server/repos/indexDb.ts`, `server/repos/indexer.ts`, `server/repos/limit.ts` (new), `server/repos/reposPlugin.ts`, `server/repos/routes.ts`, `server/repos/races.test.ts` (new), `server/repos/indexDb.test.ts`, `server/repos/retrieve.test.ts`, `server/repos/routes.test.ts`, `.sdlc/repo-qa/tasks.md`, `.sdlc/repo-qa/conversation-build.md`

### T-007: A clone is stopped at 200 MB while it runs, and git is hardened

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | M |
| **Stacks** | frontend |
| **Test Cases** | E2E-006, TC-021, TC-051, TC-SEC-002, TC-SEC-007, TC-SEC-012 |
| **Golden Cases** | GD-014 |
| **Requirements** | R-002, R-003, R-004 |

**What it delivers:** a hostile repo can't fill the disk, git can't be steered, and no code from a repo ever runs. Refusals still explain themselves in the dialog.

**Acceptance Criteria:**
- [x] **Size watch (F-2, D-9):**
  - The scratch folder is watched every second, by disk blocks and file count.
  - git is killed past 200 MB or about 100k files, with a 413 and the scratch folder removed.
  - A refused Refresh resets to the old commit.
- [x] **git hardening (F-9):**
  - `--` goes before the URL and the path.
  - Environment: `GIT_ALLOW_PROTOCOL=https`, `GIT_NO_LAZY_FETCH=1`.
  - Config: `protocol.file.allow=never`.
  - fetch and reset carry `-c core.symlinks=false -c core.hooksPath=/dev/null`.
  - git older than 2.45.1 is refused at start.
- [x] **No repo code runs:** the marker fixture (`postinstall`, a git hook, a Makefile, `setup.py`) leaves no marker after follow, index and ask, and `server/repos` spawns only `git` and `claude`.
- [x] **Refusal messages:** the dialog shows each one, as built.

**Likely files:** `server/repos/store.ts`, `server/repos/git.ts`, `src/repos/repoName.ts`, `e2e/fixtures/fake-git.mjs`.

**Build note (2026-12-06):** all criteria met; no AI surface touched, so no eval ran and the C-5 gap (4.17, needs ≥ 4.20) stays carried. The watch lives in the new `server/repos/sizeWatch.ts` (`watched`, `folderUsage`): every second it counts entries (before any lstat, so a file-count bomb is caught fast) and bytes as the larger of apparent size and blocks × 512 (the existing sparse "huge" fixture still reads as 210 MB). The cap of 100,000 counts every entry, folders included. Too many files is a new refusal `too-many-files` (413, "This repo has over 100,000 files, over the limit. Not followed."); too old a git is `git-old` (503, "Commonplace needs git 2.45.1 or newer. Update git, then restart Commonplace."), checked once when the plugin mounts (`versionChecked`). `protocol.file.allow=never` is set through `GIT_CONFIG_COUNT`/`KEY_0`/`VALUE_0`, so it covers every git call. Refresh now runs `rev-parse --verify HEAD` first and, if fetch or reset goes over a limit, `reset --hard <old> --`; the pack git fetched may stay in `.git` until the next Refresh. TC-051: names of dots alone (`...`) are now refused. The existing refresh test in `routes.test.ts` now expects three hardened calls (rev-parse, fetch, reset). An Unfollow still waits for git rather than killing it (unchanged from T-006). Known flakes: `e2e/ocr.spec.ts` (Discard during OCR) and the OCR-dependent `e2e/repeated.spec.ts` failed once in the full preview run and passed on re-run.

**Files changed:** `server/repos/git.ts`, `server/repos/git.test.ts` (new), `server/repos/sizeWatch.ts` (new), `server/repos/sizeWatch.test.ts` (new), `server/repos/noRepoCode.test.ts` (new), `server/repos/store.ts`, `server/repos/routes.ts`, `server/repos/reposPlugin.ts`, `server/repos/routes.test.ts`, `src/repos/api.ts`, `src/repos/api.test.ts`, `src/repos/repoName.ts`, `src/repos/repoName.test.ts`, `e2e/fixtures/fake-git.mjs`, `.sdlc/repo-qa/tasks.md`, `.sdlc/repo-qa/conversation-build.md`

### T-008: Failed or interrupted indexing says why, and Refresh retries

| Field | Value |
|:------|:------|
| **Blocked by** | T-002 |
| **Status** | done |
| **Complexity** | S |
| **Stacks** | frontend |
| **Test Cases** | E2E-008, E2E-011, TC-025, TC-026, TC-027, TC-075 |
| **Golden Cases** | GD-017 |
| **Requirements** | R-014 |

**What it delivers:** a failed index shows the right message, and Refresh recovers it. A second Commonplace holding the index gets a clear message instead of an error.

**Acceptance Criteria:**
- [x] **Failure codes:** each one gets its design message.
  - `fts-unavailable`: `fts` won't load.
  - `failed`: the indexer threw.
  - `interrupted`: set at helper start for a repo left *indexing* (D-13).
- [x] **Index busy (D-16):** a locked index file gives 503 `index-busy` and the tab message.
- [x] **Accessibility:** the disabled Ask has an accessible name, failure messages are in a live region, and focus is visible.

**Likely files:** `server/repos/indexer.ts`, `indexDb.ts`, `routes.ts`, `src/ui/repos/Repos.tsx`, `src/repos/api.ts`.

**Build note (2026-12-06):** all criteria met; no AI surface touched, so no eval ran and the C-5 gap (4.17, needs ≥ 4.20) stays carried. The card messages, the disabled Ask's name, the `role="alert"` live regions, `:focus-visible` and the `index-busy` words were already in place from T-002/T-005 (their tests in `Repos.test.tsx` and `api.test.ts` cover TC-075's name and live-region parts); this task added the server side. `IndexDb` now opens even when `fts` won't load, remembers that, and `writeChunks` reopens the connection to try `fts` again (so Refresh retries after going online) or throws `FtsUnavailable`, which the indexer records as `fts-unavailable`. D-13 runs once, on the first successful open of the helper. A lock error from DuckDB becomes `IndexBusy`, `route()` answers 503 `index-busy`, and the failed open is forgotten so the next request tries again. `close()` now closes the DuckDB instance too. Test seams: `IndexDb`'s optional `loadSearch` (TC-027) and fake-git's `broken` repo (an unreadable file that a fetch fixes, E2E-008). Deviation: E2E-011 stubs the helper's 503 with `page.route`, since the preview server's index is already open by earlier specs; the real lock is covered by TC-025 in `failures.test.ts` with a child process holding the file. `indexDb.ts` is at 300 lines.

**Files changed:** `server/repos/indexDb.ts`, `server/repos/indexer.ts`, `server/repos/routes.ts`, `server/repos/failures.test.ts` (new), `e2e/fixtures/fake-git.mjs`, `e2e/repos.spec.ts`, `.sdlc/repo-qa/tasks.md`, `.sdlc/repo-qa/conversation-build.md`

### T-009: Only the app's own page on this computer can reach the helper

| Field | Value |
|:------|:------|
| **Blocked by** | None |
| **Status** | done |
| **Complexity** | S |
| **Stacks** | frontend |
| **Test Cases** | TC-SEC-001, TC-SEC-008 |
| **Golden Cases** | — |
| **Requirements** | R-007 (security F-1, F-10) |

**What it delivers:** another site, a rebound hostname or a LAN machine gets 403 from `/api/repos`. Repos' files are private to the user.

**Acceptance Criteria:**
- [x] **Guard (F-1):** a repos guard runs before `route`. It checks that the Host hostname is loopback or `*.localhost`, that the peer address is loopback, and then `sameOrigin`.
- [x] **Config test:** a test fails if `server.host` or `allowedHosts: true` is set.
- [x] **Permissions (F-10):** `~/.commonplace/repos` is created 0700 and `index.duckdb` 0600.
- [x] **Logs (F-10):** `console.error` never receives git's printed output.

**Likely files:** `server/repos/reposPlugin.ts`, `server/repos/git.ts`, `vite.config.ts` (test only).

**Files changed:** `server/repos/reposPlugin.ts` (modified: `localOnly` guard), `server/repos/privateFiles.ts` (new), `server/repos/indexDb.ts` (modified), `server/repos/store.ts` (modified), `server/repos/guard.test.ts` (new)

**Build note (2026-12-06):** `localOnly` (reposPlugin.ts) checks Host is `localhost`, `*.localhost`, `127.x.x.x` or `[::1]`, the peer is `::1`/`127.x`/`::ffff:127.x`, then `sameOrigin`; refusals stay 403 `origin`. `privateFolder` creates and chmods `repos` 0700 (indexDb and store); `index.duckdb` is chmodded 0600 after DuckDB creates it (the 0700 folder covers the `.wal`). The config and log tests passed on first run: they pin behaviour that already held (no `host`/`allowedHosts` set; errors are logged by name only). Two blank lines removed in indexDb.ts to stay at 300 lines. Live check on a dev server: same-origin 200, rebound Host 403, cross-site 403, folder `drwx------`, index `-rw-------`.
