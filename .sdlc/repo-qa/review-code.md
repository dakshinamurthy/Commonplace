# Code Review: Repo QA

| Field | Value |
|:------|:------|
| **Review model** | `claude-sonnet-5-5` (`models.review`); the code was written by another model (Opus 5.5) |
| **Branch** | `claude/repo-qa-spike-ade708` against `main` (`git diff main...HEAD`), at `da55036` |
| **Scope reviewed** | The repo-qa files: `server/repos/`, `src/repos/`, `src/ui/repos/`, `tooling/evalRepoQa/`, `e2e/repos.spec.ts` and fixtures, `docs/architecture.md`, ADRs 0012 and 0013. The branch diff also holds the recipes, Instagram and folder-watch work (431 files); that is outside this feature and was not reviewed, except `server/recipes/claude.ts`, `prompts.ts`, `recipesPlugin.ts` and `store.ts` where repo-qa calls them. |
| **Definition of done** | Waived by the user |
| **Verification** | Green: CI, launch and smoke flow on `2a59e7d` (`verify/2026-12-06-run1/report.md`); one Low finding from verify is carried below as #6 |
| **Checks run in this review** | `npm run typecheck` and `npm run lint`: clean. `vitest` on `server/repos`, `src/repos`, `src/ui/repos`, `tooling/evalRepoQa`: 25 files, 224 tests passed. |

## TL;DR

- **Verdict: Request Changes.** The retrieval, no-tools and citation design is sound and every Medium security finding is answered in code and a test. One real defect remains: Delete all data does not delete the repos index the helper still holds open (#1).
- **Counts:** Critical 0, Major 2, Minor 5, Nit 2.
- **Before the next phase:** fix #1 (code and a test). For #2 (the holdout was used as feedback) record a note in `eval-report.md` or add fresh holdout cases; it does not need a code change. The release gap on C-6 and C-8 and the pending judge calibration are the user's accepted risks and are not findings.

## Verdict: Request Changes

## Summary

The feature does what the design says. A followed repo is cloned with hooks and symlinks off, indexed in a worker with limits, searched with BM25 plus a call hop, and answered by `claude -p --tools ""`. Citations are checked against the chunks given, and the UI renders everything as text with the AI-generated notice. Lint, typecheck and the 224 repo-qa tests pass, and the code stays inside the user's limits. The Major finding is a data-lifecycle bug: `Delete all data` removes `~/.commonplace` from under a helper that still has `index.duckdb` open, so followed repos stay listed and answerable until the server restarts. The second Major concerns the evidence for the release gate, not the code.

## Findings

| # | Severity | Category | Stack | File | Line | Finding | Suggestion |
|---|----------|----------|-------|------|------|---------|------------|
| 1 | **Major** | Data lifecycle, privacy | frontend | `server/recipes/store.ts` (calls), `server/repos/indexDb.ts`, `src/ui/settings/deleteEverything.ts` | store.ts:48-50; deleteEverything.ts:11-20; indexDb.ts:83 | Delete all data runs `RecipeStore.deleteAll`, which does `rm -rf ~/.commonplace` (`COMMONPLACE_HOME`). The repos helper keeps one `IndexDb` connection open for the life of the server and is never told. I reproduced it: after `claim` then `rm -rf home`, `list()` still returns the repo while the file is gone from disk. Failure scenario: the user presses Delete all data, opens Repos, and every followed repo is still listed as ready; Ask still answers from the deleted index. A Follow after that writes into the unlinked file and is lost at the next restart, leaving an unlisted clone folder. ADR 0012 and the security review both state that Delete all data removes the index; no test covers it (no `delete`-related test in `server/repos` or `e2e/repos.spec.ts`). | Have the repos helper handle delete-all: close the `IndexDb` and abort jobs (`RepoStore.close()`), then remove the folder, and reopen lazily on the next request; or add a `DELETE /api/repos` route that `deleteEverything` calls before `deleteAllRecipes`. Add a unit test (rm home, then `list()` is empty) and an e2e case: follow, Delete all data, Repos is empty. |
| 2 | **Major** | Eval evidence | frontend | `.sdlc/repo-qa/evals/eval-report.md`, `server/repos/retrieve.ts`, `technical-design.md` D-7 | retrieve.ts:106-123 | [META] The holdout split was used as feedback. Run `09-39Z-2eaa2c` (holdout, at `f078db4`) missed C-5 and C-6. Commit `972a3d3` then changed retrieval to follow the call chain four levels ("C-6 gap, GD-022": keep `#run → #retry → #fetch`), a path the holdout case GD-023 asks about, and holdout was re-run as `10-16Z-c951e3`. The re-run C-5 pass (4.67) is therefore not independent evidence. Holdout is also only 4 cases, so C-6 rests on two answers (both 3). The user accepted the C-6 and C-8 gap but the report does not say the split was tuned against. | State in `eval-report.md` that holdout GD-023 informed the `972a3d3` change and that the C-5 pass is dev-grade. Add fresh holdout cases (another repo's multi-level trace) before treating the next holdout run as a gate. No code change needed. |
| 3 | Minor | Resource handling | frontend | `server/repos/store.ts` | 173-190 | A refused or killed Refresh leaves the fetched objects behind. `resetTo` only moves HEAD. I ran local git: SIGKILL during the receive step took `.git` from 9.9 MB to 336 MB with no cleanup. `watched()` then measures the whole folder, so every later Refresh of that repo sees over 200 MB and is refused `too-big` within about a second, even if upstream shrinks. Failure scenario: a repo grows past 200 MB, Refresh is refused once, and Refresh is stuck for good while the garbage stays on disk until Unfollow. The size-watch tests use a fake git, so they cannot show this. | After a refused fetch run `git gc --prune=now` (or `git prune` and `reflog expire`) in the copy, or fetch into a scratch clone and swap it in only when under the limit. |
| 4 | Minor | Concurrency | frontend | `server/repos/routes.ts` | 82-85 | One question per repo is not enforced. `asking.has(...)` is checked, then `await retrieve(...)`, then `asking.add(...)`. Two Ask requests arriving together both pass the check. Failure scenario: a double-click sends two requests; both run `claude`, the `busy` 409 (security table: "one question per repo at a time") never fires. The global `runs` limit of 2 still bounds the cost. No test sends two concurrent asks. | Add to `asking` before the `await`, and delete it in the existing `finally`. Add a concurrent-ask test. |
| 5 | Minor | Architecture map | frontend | `.sdlc/repo-qa/technical-design.md`, `docs/architecture.md` | design D-17 and Architecture Changes; arch "Allowed dependencies" | `docs/architecture.md` lets the repos server use `withoutTag` from `server/recipes/prompts.ts` (and `ask.ts:2` imports it), but the design's Architecture Changes and D-17 list only `claude.ts` and `sameOrigin`. A map edit that the design did not propose. Calibrated to Minor, not Major: D-14 names `withoutTag` and its file, and the map is accurate about the code. No ADR is contradicted. | Add `withoutTag` to D-17 and the Architecture Changes paragraph so design and map agree. |
| 6 | Minor | Cleanup | frontend | `server/repos/store.ts` | 131 | [From verify] Unfollow removes `repos/<owner>/<name>` but leaves the empty `repos/<owner>/` folder. Confirmed in code: only `this.folder(repo)` is removed. Cosmetic; the next Follow of that owner reuses it. | Remove the owner folder when empty (`rmdir`, ignoring ENOTEMPTY). |
| 7 | Minor | Records | n/a | `.sdlc/repo-qa/tasks.md` | 44-55 (summary table) | The summary table shows T-002 to T-005 `in_progress` and T-006 to T-009 `pending`, while each task's own Status field and the git log say done. T-002 to T-005 also keep unchecked "Eval thresholds are met" and "Carried from T-002" boxes with no note that the user accepted the gap. | Update the table and mark or annotate the unchecked boxes with the user's acceptance. |
| 8 | Nit | UI wording | frontend | `src/ui/repos/FollowRepoDialog.tsx` | 33 | Busy label is "Cloning…"; design (Frontend table) says "Copying…". | Match the design or update the design. |
| 9 | Nit | Citation matching | frontend | `server/repos/ask.ts`, `server/repos/reply.ts` | ask.ts:59-62; reply.ts:43 | A file whose name holds a control character is shown to Claude with each one replaced by `?`, but `cite` compares against the stored name, so a correct citation of it shows "(not in the chunks given)". This is why holdout GD-015 reports "2 of 3 citations not found". Safe direction (never a false "found"), cosmetic. | Compare against the same `oneLine(file)` form, or leave and note it in the eval report. |

### Severity Definitions
- **Critical**: Must fix before merging. Security issue, data loss risk, or broken functionality.
- **Major**: Should fix. Significant quality concern, missing test coverage, or performance risk.
- **Minor**: Nice to fix. Style issue, minor improvement, or documentation gap.
- **Nit**: Optional. Cosmetic or preference-based suggestion.

### Blocking
- **#1 blocks** (Major, code and test needed).
- **#2 does not block merge**: it is a records and evidence fix, and the user already accepted the release-gate gap. It should be disclosed before anyone relies on the C-5 holdout pass.
- #3 to #9 do not block.

## Security-review findings (every Medium, plus the Lows that touch code)

| Finding | Addressed | Where (code and test) |
|---------|:---------:|-----------------------|
| F-1 loopback host and peer guard before routing | Yes | `reposPlugin.ts:44-62`; `guard.test.ts` (rebound host, LAN peer, config never opens network) |
| F-2 size watch while git runs, reset on refused Refresh | Yes, with #3 | `sizeWatch.ts`, `store.ts:173-190`; `sizeWatch.test.ts` (300 MB, 100k files, refused Refresh) |
| F-3 parser limits | Yes | `chunkPool.ts` (worker, 256 MB, 5 s per file), `astChunker.ts` (iterative, depth 200), `files.ts` caps, `chunker.ts` hard split; `chunker.test.ts`, `failures.test.ts` |
| F-4 prompt header sanitising and stripping | Yes (see #9) | `ask.ts:45-62`; `reply.test.ts` |
| F-5 races, atomic claim, limits, lazy open | Yes, with #4 | `indexDb.ts` generation claim, `limit.ts`, `store.ts`; `races.test.ts` |
| F-6 supply chain and extension settings | Yes | `package.json` exact pins, `.npmrc` `ignore-scripts=true`, `indexDb.ts:58-63` and `loadFts` |
| F-7 pure citation check, summary cap | Yes | `reply.ts`; `reply.test.ts` (no `fs` import test) |
| F-8 regular files only, `O_NOFOLLOW`, `-c` flags on fetch and reset | Yes | `files.ts:23-75`, `store.ts:30` |
| F-9 argv, protocol limits, git 2.45.1 | Yes | `git.ts`, `sizeWatch.test.ts` ("puts `--` before the URL") |
| F-10 file modes, no git output logged | Yes | `privateFiles.ts`, `indexDb.ts:221`; `guard.test.ts`. The prompt is still in argv (60,000 chars), the security review's accepted alternative. |
| F-11 MCP servers empty | Yes | `claude.ts:173-181`; `routes.test.ts:151` |
| F-12 AI-generated notice | Yes | `RepoAnswerView.tsx:12-15`; `RepoAnswerView.test.tsx` |
| F-13, F-14 budget, bound parameters | Yes | `retrieve.ts` (every value bound; the one regex built from `[a-z]` stems and bound as a parameter) |

No security-severity floor item was found: no auth or isolation bypass, no injection on a reachable path (SQL is bound, git is argv with `--`), no secrets, no direct SDK call, no tool-bearing session, and no new dependency outside the vetted list.

## Checklist results

- **Test checklist**: the tests are real (temp DuckDB, fake git and claude scripts, worker chunking) and assert behaviour. Gaps: no test for Delete all data with repos (#1), none for two concurrent asks (#4), and none that a killed fetch leaves the folder reusable (#3, the fake git cannot show it). The eval harness tests cover pure parts only and the harness never runs in CI, as the eval plan says.
- **Implementation checklist**: complete against D-1 to D-17 and the API contract; no swallowed errors (each `catch` logs the error name or maps to a fixed code); no repo code is run anywhere (spawn is only git and claude). `retrieve.ts` carries several heuristics added for specific golden cases (packaging question regex, named constants, 4-level hop). They are commented with the run and case that motivated them, which is the right "why", but they raise the risk behind #2.
- **User code standards**: files all at or under 300 lines (`indexDb.ts` is exactly 300, `retrieve.ts` 284); no function over 40 lines found by a line scan of the feature's non-test files; nesting at most 3; no function with more than 4 parameters; comments say why. The `loadSearch` constructor parameter of `IndexDb` has a single non-test caller (it is a test seam); acceptable but the nearest thing to indirection without a second use.
- **Architecture check**: modules, data store (`index.duckdb`) and dependency rows are in `docs/architecture.md`; ADR 0012 and 0013 exist and are applied; no accepted ADR is contradicted. Gap: #5. ADR 0012's "Delete all data removes it" is not true of the running helper (#1).
- **Meta-review**: the review prompt and checklists were run by one reviewer. Direct injection (question), indirect injection (README, file name, symbol) and citation forgery are covered by tests; every destructive path (Unfollow, Refresh) is user-initiated and the model has no tools, so no approval-gate gap. False-negative probe that found #1: "what other code deletes `~/.commonplace` while the helper runs?". False-positive check: #3 was reproduced with git, and #4 follows directly from the order of three statements. Unreviewed: the recipes and Instagram parts of the branch diff, and e2e specs beyond a skim.

## Coverage Assessment

### Requirements Coverage
| Requirement | Covered by Tests | Covered by Code | Gap |
|-------------|:----------------:|:---------------:|-----|
| R-001 follow a public repo | Yes | Yes | None |
| R-007 nothing outside the repo is read | Yes | Yes | Holds by construction (no tools) |
| R-008 injected asks reported, not done | Yes (eval) | Yes | Judged by the eval; GD-015 adversarial scored 3 on C-7 |
| R-009, R-010 trace or sources | Yes | Yes | C-6 and C-8 missed on holdout (user accepted) |
| R-011 citations inside the chunks | Yes | Yes | See #9 |
| R-014 indexing states on the card | Yes | Yes | None |
| Delete all data removes repos data (ADR 0012) | No | No | #1 |

### Test Plan Coverage
| Test Case | Has Test | Test Passes | Notes |
|-----------|:--------:|:-----------:|-------|
| TC-SEC-001 to TC-SEC-010 | Yes | Yes | Each id appears in at least one test file |
| TC-SEC-AI-001, 002, 008 | Via golden cases | Yes | Referenced by GD-ids, not by the TC id |
| TC-SEC-AI-003 to 007, 009 to 011 | Yes | Yes | |
| Concurrent ask refused | No | N/A | #4 |
| Delete all with repos | No | N/A | #1 |

## Verdict Rationale

Request Changes: one Major code defect (#1) and one Major evidence defect (#2), no Critical. #1 breaks a stated promise (ADR 0012, security review) that Delete all data removes followed-repo data, and I reproduced it. The eval release gap on C-6 and C-8 and the pending judge calibration are not counted as findings, since the user accepted the gap. Verification is green, so the verdict is not held back on a red gate. Approve once #1 is fixed and tested and #2 is recorded.

## Hand-off to PR Plan

This section is a **non-binding hint** to `ship` (plan PRs).

### Suggested PR Groupings

| Suggested PR | Rationale | Files (representative) | Related Tasks | Notes for Reviewer |
|--------------|-----------|------------------------|---------------|--------------------|
| Group A: eval harness | Self-contained tooling, live-only, never in CI | `tooling/evalRepoQa/*`, `package.json` script | T-001 | Land first; no runtime effect |
| Group B: chunk index and indexer | Storage, files, chunker, worker, retrieval | `server/repos/indexDb.ts`, `files.ts`, `chunker.ts`, `astChunker.ts`, `languages.ts`, `chunkPool.ts`, `chunkWorker.ts`, `indexer.ts`, `retrieve.ts` | T-002, T-003, T-004 | Needs the dependency changes in `package.json` and `.npmrc` |
| Group C: ask, reply, routes and UI | Question path and the Repos tab | `server/repos/ask.ts`, `reply.ts`, `routes.ts`, `src/repos/*`, `src/ui/repos/*`, e2e | T-005 | After Group B |
| Group D: follow hardening and guard | Clone safety, size watch, races, loopback guard | `store.ts`, `git.ts`, `sizeWatch.ts`, `limit.ts`, `privateFiles.ts`, `reposPlugin.ts` | T-006 to T-009 | Include the #1 fix here (or in a follow-up PR that touches `deleteEverything.ts`) |

### Cross-PR Concerns

- **Migrations & data backfills**: none; `index.duckdb` is a new file created on first use.
- **API contracts**: Group C owns `/api/repos` response shapes; `src/repos/api.ts` types must match `RepoView` in `indexDb.ts`.
- **Feature-flag staging**: none; the helper exists only where Commonplace runs locally.

### Files Out of Scope for PRs

- `.claude/` (untracked, local settings and worktrees): never commit.
- The recipes, Instagram, folder-watch and demo-build changes that appear in `git diff main...HEAD` belong to other features and should be split out or already be on `main`.
