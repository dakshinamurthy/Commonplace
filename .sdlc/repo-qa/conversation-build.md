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
