# Code Review: Recipe generator

## TL;DR

- **Approve.** The first pass asked for changes (5 Major). All five are fixed, and the re-review on the review model found no open Major. The finding that mattered most was R-2: a pipe with documents could read any file on the computer, not only the documents folder.
- **Counts.** First pass: 0 Critical, 5 Major, 14 Minor, 2 Info; the re-review added 4 Minor. Now: 0 Critical, 0 Major open. Fixed: R-1..R-5, R-7..R-19, R-21 and RR-1..RR-4. Partly fixed: R-6. Open: 1 Info (R-20, accepted by D-20).
- **Still to do:** rerun the Chrome eval cases (GD-008..010) once the Claude in Chrome extension is connected, since steps now stream their output and Read is scoped per file.

## Verdict: Approve

## Summary

The build matches the design (D-1..D-25). It has no stubs, every spawn goes through one locked-down `claudeCli`, and the tests use real modules with stand-ins only at the system boundary. The first pass found three holes in the AI safety controls and two run-state bugs:

- **AI controls:** the delimiter strip could be beaten by a nested tag (R-1); Read was not scoped to a folder (R-2); new Chrome tools went unnoticed (R-3).
- **Run state:** a half-written file broke every list (R-4); a waiting run with no valid time never expired (R-5).

Each now has a fix and a test that went red first. The review ran on `claude-sonnet-5-5`; the code was written on `claude-opus-5-5`.

## Findings

Stack is `frontend` for every finding: the recipes server runs inside the Vite plugin.

| # | Severity | Status | Category | File | Line | Finding | Fix or suggestion |
|---|----------|--------|----------|------|------|---------|-------------------|
| R-1 | Major | Fixed | LLM01 injection | server/recipes/prompts.ts | 47 | One strip pass let a nested `</UNTRUSTED_</UNTRUSTED_EARLIER>EARLIER>` rebuild the closing tag, so page text could leave the untrusted block. | `withoutTag` strips until nothing changes. After the re-review, it also catches tags with spaces in them (`< /TAG >`). Tests cover both blocks. |
| R-2 | Major | Fixed | LLM06/07 tool scope | server/recipes/prompts.ts | 60 | An unscoped `Read` under `dontAsk` could read any file (`~/.ssh`, other recipes). | `Read(//<real folder>/**)` for pipes and for screenshot generation. Folders go through `realpath` (store.ts `runFiles`, routes.ts). A real run confirmed a read outside the folder is refused. |
| R-3 | Major | Fixed | LLM08 excessive agency | server/recipes/claude.ts | 98 | The Chrome deny-list can drift: a tool added by an extension update would be usable by every pipe. | Steps stream (`stream-json`). `watchStepTools` reads the init event's tool list as it arrives and kills `claude` on any Chrome tool the pipe's kind doesn't allow. `readStepAnswer` checks the list again at the end. |
| R-4 | Major | Fixed | Run state, CWE-367 | server/recipes/store.ts | 152 | Files were written in place, so a partial file threw `SyntaxError` and every list returned 500. | Writes go to a temp file, then a rename. A damaged file is skipped and its name logged. |
| R-5 | Major | Fixed | Correctness (R-010) | server/recipes/runRecord.ts | 62 | A missing or invalid `waitingSince` gave NaN, so the run never expired. | `age()` takes the first valid time, or Infinity, so the run expires. A TC-016 case was added. |
| R-6 | Minor | Partly fixed | Classifier | src/recipes/classify.ts | 6 | Changing words were missed. | Added purchase, sign up and register; the counted-noun rule now has an object guard. Still unflagged: fill, click, save, share, create, enter, transfer. These are bounded by D-24, since an `automatic` pipe has read-only tools. |
| R-7 | Minor | Fixed | Errors visible | server/recipes/claude.ts | 79 | An error or empty result was stored as an empty finding. | The step fails with "no answer from this step". |
| R-8 | Minor | Fixed | UI contract | server/recipes/runs.ts | 95 | The step number is saved one behind while a pipe runs. | Fixed after review: the run is saved before each pipe starts. |
| R-9 | Minor | Fixed | Race (D-7) | server/recipes/routes.ts | 137 | `POST /runs` doesn't refuse a recipe that already has an active run. | Fixed after review: 409, which the card shows as "This recipe is already running." |
| R-10 | Minor | Fixed | Blocking call | server/recipes/claude.ts | 31 | stderr is never read, and a timeout reports "exited with null". | Fixed after review: stderr isn't piped, and the time limit is named. |
| R-11 | Minor | Fixed | Validation (D-22) | server/recipes/store.ts | 19 | The UUID pattern is loose and copied in three places. | One strict `UUID_PATTERN` in store.ts, used by the store, the routes and the launchd job files. A test checks the pattern refuses dashes, uppercase and short ids. |
| R-12 | Minor | Fixed | Path (F-6) | server/recipes/launchd.ts | 17 | `.pathname` is percent-encoded, which breaks folders with spaces. | `fileURLToPath`. |
| R-13 | Minor | Fixed | Uploads, CWE-434 | server/recipes/routes.ts | 17 | No magic-byte check, and Read covers the whole documents folder. | A PDF must start with `%PDF-`. Read names only the recipe's own document files, with no `--add-dir`: a real run showed `--add-dir` lets Read open the whole folder whatever the rules say. A real run with the app's own arguments read the resume and was refused the document beside it (user's go-ahead, 2026-12-05). |
| R-14 | Minor | Fixed | Test gaps | server/recipes/claude.test.ts | — | TC-025's timeout and TC-SEC-AI-10 are not asserted, and TC-SEC-03 covers two routes. | TC-025's time limit is asserted (`claudeCli(300)`); E2E-011 now sends every state-changing route cross-site and expects 403; `noAgency.test.ts` covers TC-SEC-AI-10. |
| R-15 | Minor | Fixed | UI state | src/ui/recipes/useRun.ts | 33 | Any error forgets a run that is still going. | Fixed after review: the run stays beside its error and polling retries. |
| R-16 | Minor | Fixed | Delete during a run | server/recipes/runs.ts | 92 | A deleted recipe's run keeps going and writes its file again. | Fixed after review: every save checks the recipe still exists, and the run stops if not. |
| R-17 | Minor | Fixed | Performance | server/recipes/store.ts | 116 | Every run file is read on every list, with no retention; there are three ways to find `claude`. | Each recipe keeps its newest 20 finished runs (agent's pick on the user's go-ahead); running and waiting runs are never removed. One `findClaude` in claude.ts serves launchd and scheduled runs. |
| R-18 | Minor | Fixed | Schedule edit | server/recipes/launchd.ts | 88 | A failed re-bootstrap leaves the card "On" with no job. | A failed change to a schedule that was on removes what is left of the job and clears the stored schedule, so the card reads Off. |
| R-19 | Minor | Fixed | Error handling | server/recipes/routes.ts | 29 | A malformed `%` escape gives 500. | A malformed escape in a document name answers 400 `name`. |
| R-20 | Info | Open | D-20 accepted | server/recipes/runs.ts | 17 | Two helper processes could both resume one run. | Accepted by D-20. A `wx` lock if ever needed. |
| R-21 | Info | Fixed | Errors visible | server/recipes/launchd.ts | 80 | `bootout` swallows every error. | bootout ignores only exits 3 and 113 (job not loaded, checked on this Mac); any other failure is a `LaunchdError`, so the route answers 500 launchd. |
| RR-1 | Minor | Fixed | Re-review | server/recipes/prompts.ts | 123 | `--allowedTools` is one comma-separated string, so a home folder with a comma or space splits the Read rule. It fails closed. | Checked with real runs on Claude Code 2.1.331: a Read rule whose path has a comma and a space stays whole in the comma-joined list. No code change needed; the comment records it. |
| RR-2 | Minor | Fixed | Re-review | server/recipes/claude.ts | 34 | stdout from `stream-json --verbose` is kept whole, with no cap. | Output is read line by line. Past 4 MB only the init and result events are kept, and one line over 4 MB stops the call. stdout is decoded as UTF-8 so a split character stays whole. |
| RR-3 | Minor | Fixed | Re-review | server/recipes/store.ts | 88 | Two writes to one recipe at once can lose a change, and a crash can leave a stray `.tmp`. | Rewrites of one recipe are queued in the store, and a failed write removes its temp file. |
| RR-4 | Minor | Fixed | Re-review | server/recipes/claude.ts | 109 | Only Chrome tool names are checked, not built-ins. | Every tool on the init list is checked, built-ins included; Read is allowed only for a step with documents. A real run listed only Read and the allowed Chrome tools, and `--tools ''` lists none. |

### Severity Definitions
- **Critical**: Must fix before merging. Security issue, data loss risk, or broken functionality.
- **Major**: Should fix. Significant quality concern, missing test coverage, or performance risk.
- **Minor**: Nice to fix. Style issue, minor improvement, or documentation gap.
- **Nit**: Optional. Cosmetic or preference-based suggestion.

## Security review findings

| Finding | Severity | Status | Answered by |
|---|---|---|---|
| F-1 Lock down every spawn | High | Addressed | `LOCKED_DOWN` and a fresh empty folder (TC-SEC-01, TC-025). Read is scoped per R-2. |
| F-2 Tools by kind | High | Addressed | READ/ACT/NEVER lists (TC-SEC-AI-04). The tool list is watched at run time per R-3. |
| F-3 Exfiltration via injected pages | Medium | Addressed | RULES line; GD-009 in evals; R-1 and R-2 closed. Residual accepted by the design. |
| F-4 Informed Allow once | Medium | Addressed | The `Ask` block in RunStatus.tsx (TC-SEC-09, E2E-002); `allow === true` only (TC-SEC-02). |
| F-5 Injection into the pipeline | Medium | Addressed | Wrapper, classifier, tool split and user review; GD-005 and GD-011 pass. |
| F-6 Plist path | Low | Addressed | Absolute paths (TC-SEC-06); R-12 closed. |
| F-7 DNS rebinding | Low | Addressed | `sameOrigin`; e2e/recipes-origin.spec.ts. |
| F-8 Provider privacy text | Low | Addressed | src/ui/App.tsx ("including scheduled runs"). |
| F-9 Storage and logs | Info | Addressed | Files 0600, folders 0700; logs carry ids, statuses and file names only (TC-SEC-10). |

## Coverage Assessment

### Requirements Coverage

| Requirement | Covered by Tests | Covered by Code | Gap |
|-------------|:----------------:|:---------------:|-----|
| R-001 typed steps or screenshot | Yes | Yes | — |
| R-002 pipeline shape, refusal | Yes | Yes | — |
| R-003 inputs once, documents | Yes | Yes | — |
| R-004 Run now | Yes | Yes | — |
| R-005 Allow once and Stop | Yes | Yes | — |
| R-006 edit a pipe | Yes | Yes | — |
| R-007 insert, remove, move | Yes | Yes | — |
| R-008 launchd job per recipe | Yes | Yes | Editing an on schedule when bootstrap fails (R-18) |
| R-009 headless scheduled runs | Yes | Yes | — |
| R-010 paused runs persist, 24 h | Yes | Yes | — |
| R-011 run safety | Yes | Yes | Some changing words unflagged (R-6), bounded by D-24 |
| R-100 failed launch on the card | Yes | Yes | — |

### Test Plan Coverage

Every TC-001..026 and TC-SEC-01..10 id appears in a test. The suites are green on this change:

- lint and type check: clean
- unit (vitest): 645 passed
- E2E (Playwright): 233 passed

The TC-SEC-AI cases are covered as follows:

- TC-SEC-AI-02, 04, 06, 07 and 08 have unit tests.
- TC-SEC-AI-01, 03, 05 and 09 are eval cases, as the test plan allows.
- TC-SEC-AI-10 has no test (R-14).

| Test Case | Has Test | Test Passes | Notes |
|-----------|:--------:|:-----------:|-------|
| TC-017 / TC-025 | Yes | Yes | The 10-minute timeout is not asserted (R-14). |
| TC-SEC-03 | Partly | Yes | Two of the state-changing routes are hit cross-site (R-14). |
| TC-SEC-AI-10 | No | N/A | P2 grep test missing (R-14). |
| All others | Yes | Yes | — |

### Evals

Release run `2026-12-05T04-19-28-238Z-evals-3` (evals/eval-report.md): 13 of 13 cases that ran pass, and every threshold in the eval plan is met. The holdout is M-001, the real Naukri run the user watched: done, 8 of 8 steps.

Since that run, step output streams and the Read rule is scoped. The pipe cases in the unit tests and E2E stand-in cover both changes. The Chrome cases (GD-008..010) still need a rerun with `--with-chrome`, which needs the Claude in Chrome extension connected.

### Architecture

No module, dependency or data store was added beyond `docs/architecture.md`. The recipes server row cites ADRs 0010 and 0011, and no accepted ADR is contradicted.

### Verification

The verify run is `verify/20261205T030859Z`: app up green, smoke green. CI has not run, because the branch isn't pushed; that waits on the user's OK to update PR #30.

## Verdict Rationale

The review rules say Approve when no Critical or Major finding is open. The five Majors are fixed, each with a test that failed first. The re-review on the review model confirmed R-1, R-2, R-4, R-5 and R-7 closed. R-3 was partly closed at re-review, because the tool list was then checked only after the step ended; it is now closed fully, since the step is stopped as soon as the list shows a tool it shouldn't have. The open Minors are bounded by controls already in place (D-24's read-only tools, D-20's single helper) or are quality items. They are follow-ups, not blockers.

## Hand-off to PR Plan

### Suggested PR Groupings

| Suggested PR | Rationale | Files (representative) | Related Tasks | Notes for Reviewer |
|--------------|-----------|------------------------|---------------|--------------------|
| PR #30 (existing): Recipe generator | It is already open for this feature; the user asked that it be updated, not merged (DoD-6). | `server/recipes/*`, `src/recipes/*`, `src/ui/recipes/*`, `e2e/recipes*.spec.ts`, `tooling/evalRecipes/*`, `.sdlc/recipe-generator/*` | T-001..T-011, evals, review | Read `server/recipes/prompts.ts` and `claude.ts` first: the lockdown, tool split and stream watch are the safety core. |

### Cross-PR Concerns

- **Migrations and data backfills:** none. Data lives in `~/.commonplace`, outside the repo.
- **API contracts:** `/api/recipes/*` is served by the Vite plugin, and its only consumer is the app in the same PR.
- **Feature-flag staging:** none.

### Files Out of Scope for PRs

- None found.
