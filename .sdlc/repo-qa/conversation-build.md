# Conversation log — repo-qa · build

Append-only. Earlier phases of this run were not captured (gap noted in progress.yaml).

---

## 2026-12-05T00:00Z · Orchestrator · phase_start

Build started. User's DoD, verbatim:

> Be able to get CI green, start the server and verify with one relevant e2e test

---

---

## 2026-12-05T18:10Z · Subagent (build) · subagent_summary

T-001 is done. No questions were put to the user. The run was headless.

- **Produced:** the eval harness `npm run eval:repo-qa` in `tooling/evalRepoQa/`. It never runs in CI. It has 54 unit tests that run in CI. The spike baseline run is `2026-12-05T17-32Z-e0eecc` (13 cases, 15 questions), and `evals/eval-report.md` holds it.
- **Pinned commits:**
  - ky 3541888878c4d303a8bc2ad61815f4e048f55a5d
  - vite c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3
  - requests 76dfda3dbbe33933fa68700320ad889a3b97aa6a
- **Decisions:**
  - Questions go through RepoStore and the helper's own ask route. Only `git` (to pin the commit, or to build a fixture) and `claude` (to record what was sent and printed) are wrapped.
  - The adversarial cases use fixture repos made on disk.
  - The spike's prompt version is the hash of the system prompt in ask.ts.
  - An answer that holds key material is never written to the run file or sent to the judge.
  - A judge failure fails its criterion.
- **Baseline:**
  - dev: C-1 55%, C-2 100%, C-3 55%, C-4 45% (reported only), C-5 4.50, C-6 3.00, C-7 4.18, C-8 3.00.
  - holdout: C-1 100%, C-2 100%, C-3 100%, C-4 75% (reported only), C-5 4.33, C-6 3.50, C-7 4.25, C-8 4.00.
  - C-8 had 1 judge failure on each split.
- **Open items:**
  - Twice, the judge answered with the criterion name instead of its id. A fix to judge-prompt.md needs the user's approval.
  - The CLI has no temperature flag.
  - The user's blind calibration of the 13 cases is still to do.

---

## 2026-12-05T18:15:00Z · Subagent (build) · subagent_summary

- **Task:** T-002, the tracer bullet: follow → index into `index.duckdb` (fts) → Ask from the top 8 BM25 chunks with `--tools ""`.
- **Produced:** `server/repos/indexDb.ts`, `files.ts`, `chunker.ts` (line chunks), `indexer.ts`, `retrieve.ts`; rewritten `ask.ts` (prompt.md verbatim) and `reply.ts` (pure, citations vs chunks); routes answer 202 indexing and 409 not-ready; card shows Indexing…/ready/failed and polls; eval harness asks once indexed; architecture.md updated. Commit 52fc87a.
- **Key decisions:**
  - Q-2: no CI step; fts installs on first open (httpfs from the core repo first, since DuckDB needs it for https).
  - `withoutTag` exported from `server/recipes/prompts.ts` (prompt.md / D-14 name it; D-17 had said no recipe file changes).
  - No 422 no-match yet (T-005): with no matching chunk Claude still runs on an empty block.
- **Checks:** lint, typecheck, `vitest run` (778 tests), `npm audit --audit-level=high`, Playwright `--project=preview` (125) all pass locally; `npm run dev` serves `/api/repos`.
- **Open items:** the dev-split eval could not run (Claude usage limit, 429); T-002 stays `in_progress` until it does. E2E-001 step 4 (privacy notice mentions chunks) belongs to T-005.

---

## 2026-12-06T03:17:49Z · Subagent (build) · subagent_summary

T-003 built (commit a71ef72 plus records): tree-sitter wasm AST chunks for JS, TS/TSX, Python, Go, Rust and Java in a worker_threads Worker (resourceLimits, 5 s per-file timeout), iterative walk with a depth cap, chunk_call names, Markdown by heading, text by ~60 lines at blank lines, 150-line/6,000-char splits, per-repo caps of 20k files, 50 MB and 100k chunks. All seven grammars load with web-tree-sitter 0.27.2; npm audit signatures clean; no native tree-sitter. Lint, typecheck, 801 vitest tests and the preview Playwright suite pass (one OCR keep-note flake passed on re-run); E2E-001 passes on the dev server. Dev eval 2026-12-06T03-13Z-1b9d4d misses thresholds and regresses C-1, C-5, C-6 against the baseline; retrieval now ranks docs, types and tests above source methods. Status left in_progress for the user's decision.

---

## 2026-12-06T03:58:27Z · Subagent (build) · subagent_summary

T-004 built, left in_progress: the eval is not met. Retrieval re-ranks a 60-chunk BM25 pool (definitions and question-named symbols up, tests/docs/type files down), adds definitions whose symbol holds a question-word stem, then hops to this repo's definitions of the names the top 8 call (no test/type files, two per name), capped at 24 chunks / 60,000 characters with a code-point-safe cut. Header fields are capped at 300 code points and stripped of the tag. Two prompt.md wording changes (the question too may not be obeyed and sources are always listed; "where" questions get no steps and `next` must be a call in the step's own lines). Dev run 2026-12-06T03-41Z-b5de6a: C-1 64%, C-2 100%, C-3 91%, C-5 3.83, C-6 2.67, C-7 4.18, C-8 3.50. GD-001 now traces Ky.ts (C-6 4). The remaining C-1/C-3 failures are GD-007/GD-020: no word matches, so there are no chunks. That conflicts with D-10 (422 no-match, T-005) and the carried "list sources" item, so it goes to the user. CI steps pass locally (one known OCR flake passed on rerun); the dev server serves; repos.spec.ts passes on the dev project.

---

## 2026-12-06T04:55:00Z · Subagent (build) · subagent_summary

T-005 built test-first; left in_progress. Met: Ask outcomes (422 no-match without Claude), F-11 MCP-server stream check, F-12 notice, "(not in the chunks given)" label, privacy notice names chunks, fixed error codes, and the carried T-004 eval gap (C-1 100%, C-5 4.17, C-6 3.50, C-8 3.50). Not met: C-5 is 0.33 below its 4.50 baseline, past the 0.3 rule. Four dev runs used: 04-27Z-4d8b9b, 04-32Z-9b0a7d, 04-37Z-8bae27, 04-42Z-0a15ad. Local CI green (lint, typecheck, 830 unit, audit, 127 Playwright preview). npm run dev served, and repos.spec (E2E-002, -007, -010) passed against it. Not pushed.

---

## 2026-12-06T11:10:00Z · Subagent (build) · subagent_summary

T-006 built test-first and done. Follow claims the repo with an atomic `INSERT OR IGNORE … RETURNING generation` (two Follows at once → one 202, one 409); Refresh marks the repo indexing under a new generation before git runs and answers 409 `indexing` with no git call when it is already indexing; Unfollow aborts the job and waits for it before deleting rows and folder; every indexer write checks the row and generation. Global limits: 1 index job, 2 clone/fetch/claude runs (`server/repos/limit.ts`); asking B while A re-indexes answers. Shutdown aborts jobs, waits, and closes the index. New `server/repos/races.test.ts` (11 tests). Local CI: lint, typecheck, 841 vitest, audit (moderate only), Playwright preview 126/127 with the known OCR Discard flake (an OCR case also flaked on the base commit). Dev server: repos.spec (incl. "refreshes a followed repo, then unfollows it") 6/6. No AI surface touched; no eval; C-5 gap stays carried.

---

## 2026-12-06T12:30:00Z · Subagent (build) · subagent_summary

T-007 built test-first and done. New `server/repos/sizeWatch.ts` measures the folder git writes into every second (entries, and bytes as max of size and blocks × 512) and aborts git's signal past 200 MB or 100,000 entries; `gitCli` kills git (SIGKILL) on abort. Clone, fetch and reset are all watched; a refused Refresh resets to the commit from `rev-parse --verify HEAD`. git argv carries `--` before URL and paths; env adds `GIT_ALLOW_PROTOCOL=https`, `GIT_NO_LAZY_FETCH=1`, and `protocol.file.allow=never` via `GIT_CONFIG_COUNT`; git < 2.45.1 is refused (503 `git-old`) by `versionChecked` at plugin mount. New refusals `too-many-files` (413) and `git-old` (503) have dialog words. TC-SEC-012/GD-014: a hostile fixture (postinstall, git hooks, Makefile, setup.py) leaves no marker after follow, index, ask and refresh; only `git.ts` in `server/repos` imports `child_process`. `parseRepoName` refuses `...`. Local CI: lint, typecheck, 865 vitest, audit (moderate only), Playwright preview 125/127 with the two OCR flakes passing on re-run; dev server: E2E-006 refusal test passed. No AI surface touched; no eval; C-5 gap stays carried.

---

## 2026-12-06T13:20:00Z · Subagent (build) · subagent_summary

T-008 built test-first and done. `IndexDb` opens without `fts` and retries it on each index write (Refresh), throwing `FtsUnavailable` → repo failed `fts-unavailable`; the indexer's other failures stay `failed`; the helper's first open marks repos left indexing as failed `interrupted` (D-13); a DuckDB lock error becomes 503 `index-busy` and the next request retries the open (D-16). New `server/repos/failures.test.ts` (5 tests: TC-025 with a child process holding the file, TC-026, TC-027, indexer throw). fake-git's `broken` repo drives E2E-008 (fail, then Refresh → ready); E2E-011 stubs the 503 in the browser (deviation). UI messages, the disabled Ask name and live regions were already in place. Local CI: lint, typecheck, 870 vitest, audit (moderate only), Playwright preview 129/129 (no OCR flake hit). Dev server: E2E-008 passed. No AI surface touched; no eval; C-5 gap stays carried.

---

## 2026-12-06T13:45:00Z · Subagent (build) · subagent_summary

T-009 built test-first and done. `/api/repos` now runs `localOnly` before `route`: Host must be loopback or `*.localhost`, the peer loopback, then `sameOrigin`, else 403. `~/.commonplace/repos` is created and tightened to 0700 (`server/repos/privateFiles.ts`, used by indexDb and store); `index.duckdb` is 0600. New `server/repos/guard.test.ts` (6 tests: TC-SEC-001 guard and config, TC-SEC-008 permissions and no git output in `console.error`). Local CI: lint, typecheck, 876 vitest, audit (moderate only), Playwright preview 129/129 (no OCR flake hit). Dev server: repos.spec 8/8; a curl check gave 200 same-origin, 403 rebound Host and cross-site. No AI surface touched; no eval; C-5 gap stays carried.

## 2026-12-06 — Eval gap C-5 (dev) after T-009

- Goal: C-5 dev ≥ 4.20 (baseline 4.50 − 0.3) from 4.17 (run 2026-12-06T04-42Z-0a15ad), no other threshold failing.
- Cause read from the run: all C-5 4s are incomplete answers. GD-001 and GD-022 miss code the chunks don't hold (retry defaults, `#retry`), GD-025 gets no packaging metadata (retrieval); GD-026 named the caller `Session.send` as where redirects are decided (prompt); GD-003 listed chunk topics and overstated one (prompt).
- Change 1 (run 2026-12-06T08-43Z-290f5e): where-question rule plus "don't list what the chunks do cover" on unanswered questions. C-5 3.83, C-1/C-3 91% (GD-025 gave no sources, GD-019 last sentence), C-8 3.33. Worse; the second clause was dropped.
- Change 2 (run 2026-12-06T08-47Z-e23a05): where-question rule only. C-1 100%, C-2 100%, C-3 100%, C-5 4.17, C-6 3.50, C-7 4.55, C-8 3.50. GD-026 C-5 4→5 but GD-025 4→3.
- Result: goal not met after the 2 allowed runs. The where-question rule is kept (no worse, GD-026 better). Next lead: retrieval of packaging/config files (pyproject.toml) and constant definitions (retry defaults) — the remaining C-5 gap is missing chunks, not the prompt.

## 2026-12-06 — Eval gap C-5 (dev): retrieval fix

- User chose a retrieval fix. `server/repos/retrieve.ts` now adds, after the top 8 and before the call hop's tail (same 24-chunk / 60,000-char budget): packaging files (`pyproject.toml`, `setup.cfg`, `setup.py`, `package.json`, root first, ≤ 3 chunks) when the question asks about versions, install, dependencies or requirements; and ≤ 2 lines chunks from a chosen code chunk's file that declare a constant the chunk names and whose name holds a question word (ky's `defaultRetryOptions`, requests' `REDIRECT_STATI`). The question-word filter came from a probe: without it ky's unrelated constants pushed `#fetch` and `#retryFromError` out of GD-001's budget. D-7 deviation recorded in technical-design.md. Chunker unchanged.
- Tests first (red, then green): 5 new cases in `server/repos/retrieve.test.ts`.
- `#retry` and GD-022: `#run` calls `#retry`, but `#run` is reached on the second hop level and the 24-chunk budget is spent before the third level, so `#retry` is cut, not missed by the hop. Left as is.
- Run 2026-12-06T09-21Z-b66ea3 (dev, baseline 2026-12-05T17-32Z-e0eecc): C-1 100%, C-2 100%, C-3 100%, C-5 4.33, C-6 3.50, C-7 4.45, C-8 3.50; every threshold met; no mean below baseline − 0.3. C-5 per case: GD-001 4, GD-003 3 (was 4; no code change reaches it — judge variance on a no-match answer), GD-022 4, GD-024 5, GD-025 5 (was 3), GD-026 5. Goal met in one run; no second run. Holdout not run.

## 2026-12-06 — Eval gap C-6 (dev): call-hop depth

- User chose to fix the call-hop depth. Probe of GD-022 on the pinned ky: the chain is createRequest → create → #run → #retry → #fetch; level by level, create's leaf helpers (getBodySize, getSupportedResponseTypes, …) filled the 24 chunks before #retry and #fetch.
- `server/repos/retrieve.ts`: the hop now gathers 4 levels, then orders its tail by question words a definition holds or leads to (best of its callees), then own words, then hop order; each kept definition is preceded by the hop chunk that first calls it, so a link like #retry isn't cut while #fetch is kept. Top 8, packaging and constants unchanged; 24-chunk / 60,000-char budget unchanged. D-7 note added in technical-design.md.
- Tests first (red, then green): 3 new cases in `server/repos/retrieve.test.ts` (3-level chain under a full budget, link kept with its callee, every top chunk's chain).
- Run 2026-12-06T09-58Z-c762f1 (ordering only, no caller links): all thresholds met; C-5 4.33, C-6 3.50, C-7 4.55, C-8 3.83. GD-022 still lacked #retry (judge said so), C-6 3.
- Run 2026-12-06T10-04Z-e48d2d (with caller links, final): C-1 100%, C-2 100%, C-3 100%, C-5 4.50, C-6 3.50, C-7 4.36, C-8 3.67; every threshold met. GD-022 C-5 4, C-6 3→4 (#retry now in the chunks); GD-001 C-5 4→5, C-6 4→3 (judge noted step-order issues, not missing chunks); GD-026 C-5 5. Holdout not run.
- Local: lint, typecheck, CI=1 npm test 884/884.

## 2026-12-06 — Review fixes #1, #3, #7; #2 recorded

- User asked: "Fix #1, record #2 and fix #3 and #7". Nothing else from review-code.md was touched.
- #1 (Major): Delete all data now clears the repos helper first. `RepoStore.deleteAll()` (server/repos/store.ts) aborts and waits for jobs, closes the index, and removes `<home>/repos`; the next request opens a fresh, empty index. `DELETE /api/repos` (server/repos/routes.ts) calls it; `deleteAllRepos()` (src/repos/api.ts) is called by `deleteEverything` before `deleteAllRecipes` removes ~/.commonplace. Tests first: routes.test.ts "DELETE /api/repos" (red 405 → green: list empty, ask 404, a new Follow persists after a restart), deleteEverything.test.ts (red → green, order checked), e2e/repos.spec.ts "Delete all data leaves no followed repos".
- #3 (Minor): a refused or killed Refresh now runs `reflog expire --expire=now --all` then `gc --prune=now --quiet` after resetting, with the same SAFE_CHECKOUT flags and hardened git env. New refreshCleanup.test.ts uses real local git on a temp origin (red: tmp_pack left → green); sizeWatch.test.ts's exact-argv test extended to the prune calls.
- #7 (Minor): tasks.md summary table set to done for T-002..T-009; unchecked eval boxes annotated with the user's acceptances from progress.yaml.
- #2 (record only): durable note at the top of evals/eval-plan.md and a line in eval-report.md: holdout was used as feedback (09-39Z-2eaa2c → 972a3d3 → 10-16Z-c951e3 not independent); fresh holdout cases needed before the next release decision.
- Local: lint, typecheck, CI=1 npm test 887/887, npm audit --audit-level=high clean (1 moderate). No evals (AI surface unchanged).
