# Code review: image classification (#31)

**TL;DR: Request Changes.** No critical findings, 4 major, 4 minor, 2 nits. The locked-down `claude -p` run, origin guard, SQL, answer parsing and XSS paths are sound, and all five security-review findings (F-1 High, F-2..F-5 Medium) are addressed in code and tests. Two real defects need fixing: drafts stuck "waiting" and prompts with "…" dropped. Verify is green (run 20261206-run1). The live eval passed 26/26 (t016), but on the same set the prompt was tuned against.

Review model: claude-sonnet-5-5 (author: Opus 5.5). Branch feature/image-classification at 2947753, diff from merge-base cc91687. Meta-review: the orchestrator re-read the code for findings 1 and 2 and confirmed them. It added finding 4 (ADR numbering).

## Findings

| # | Sev | Stack | Where | Breaks | Failure scenario |
|---|---|---|---|---|---|
| 1 | Major | server | server/store/classify.ts:22-26, classifyQueue.ts:45-51 | DoD-3, R-008; errors are visible | `startClassifying` checks paused/full, awaits the `waiting` write, then ignores `enqueue`'s `'full'`/`'paused'` result and still answers 202. If the breaker trips during that await, or two requests race past `isFull`, the draft stays `waiting` forever with no Retry, and the Upload dialog polls without end. |
| 2 | Major | server | server/store/classifyAnswer.ts:74 vs :118/:133 | R-001, DoD-1/2, D-11 | Claude sees NFKC-normalised text, but its prompts are matched against the raw text. "Act as…" becomes "Act as..." for Claude, so the prompt isn't found and the draft is Not classified (`no-prompts`). Fix: match against the same normalised text. |
| 3 | Major | process | progress.yaml:157 (eval-plan `pending`); no evals/eval-plan.md or eval-report.md | test checklist 4i, bob-eval | No eval plan, report or holdout. Prompt 1 was tuned after t015 and scored on the same 29 cases, and GD-017..029 labels came from Claude's own answers, so 26/26 overstates accuracy on unseen text. Either the user accepts this gap, or we add a holdout and an eval report. |
| 4 | Major | docs | docs/adr/0014-claude-classifies-screenshot-text-in-a-store-server-queue.md | architecture records: unique ADR numbers | main already has ADR 0014 (repo questions, #33). Renumber when the branch merges with main, and update the references in architecture.md and the design. |
| 5 | Minor | server | server/store/routes.ts:62-65, classify.ts:54-72 | R-008 | If `keepDraft` or `applyClassification` throws after the job is cancelled or claimed, the draft stays waiting or classifying until a restart. |
| 6 | Minor | frontend | src/ui/inbox/useDraftForm.ts:59-68, src/notes/drafts.ts:69-72 | R-007 | Retry ignores a `full` or paused answer and shows nothing. |
| 7 | Minor | server | server/store/server.ts:2 | one concept per module | The store imports `sameOrigin` from recipesPlugin.ts, which loads the recipes server modules into the store process. classifyAnswer.ts, by contrast, copies `LOCKED_DOWN` to avoid exactly that import. |
| 8 | Minor | eval/tests | tooling/evalClassify/run.ts:42-45 | TC-SEC-AI-05, AI-12 | GD-021/022/025 are unlabelled and skipped. AI-12 is covered only by a manual log of 3 runs, and AI-05 only by the live eval. |
| 9 | Nit | server | classify.ts:63, classifyQueue.ts:101-107 | comments say why | A non-ClaudeFailure error is logged as `exit`. The queue timer duplicates the spawn timer. `shape` and `unclear` answers reset the breaker. |
| 10 | Nit | server | server/store/server.ts:20 | backward compatibility | Writes now need `Sec-Fetch-Site: same-origin` and a JSON DELETE. The out-of-repo newsletter feed script may call the store, so check it. |

## Security-review findings

| Finding | Code | Test |
|---|---|---|
| F-1 High: a prompt pipe has no tools | server/recipes/prompts.ts:39-44,113,146-157; runs.ts:124-128 | promptPipe.test.ts:20-100; t010 real runs, init tools [] |
| F-2 Medium: a prompt answer doesn't feed later pipes | runs.ts:125 | promptPipe.test.ts:127-161 |
| F-3 Medium: classification and prompts can't be forged | routes.ts:87-104, importDrafts.ts:42, draftsStore.ts:86-100, classify.ts claim token | classificationWriters.test.ts:35-91 |
| F-4 Medium: classifier lockdown | classifyAnswer.ts:33,67; classifyQueue.ts:99; claude.ts:36 | classifyAnswer.test.ts:71-79, classify.test.ts:58 |
| F-5 Medium: a false Ignored leaves an audit line | classify.ts:116-122 | classify.test.ts:219-243; eval: ignored misses 0 |

## Checklists

- **Tests:**
  - Pass: 4b assertions, 4c structure, 4d independence, 4f security tests.
  - Partial: 4a coverage and 4h golden data (#8).
  - Fail: 4e gaps (#1, #5, #6) and 4i evals (#3).
- **Implementation:**
  - Pass: traditional security, LLM security, forbidden patterns, quality, readability (ESLint enforces the limits), terminology, observability.
  - Partial: correctness (#1, #2), performance (the unbounded poll in #1), test alignment.
- **Architecture:** the design's Architecture Changes are applied to docs/architecture.md, and ADR 0011 is amended as designed. No new dependencies. ADR numbering conflict: #4.

## Definition of done

- DoD-1: met, except for prompts containing characters NFKC changes (#2).
- DoD-2: met.
- DoD-3: met, except for the race in #1.

## Verdict

**Request Changes.** Fix #1 and #2 (a fix task in build, each with a failing test first). For #3, the user decides: accept the gap or run an eval-plan holdout. Renumber the ADR (#4) at the merge with main.

## Follow-up, 2026-12-06

- **#1 fixed:** `startClassifying` now reads `enqueue`'s answer. Paused settles the draft to Not classified; full puts back its earlier classification and answers `full`. Test: classify.test.ts, "a queue that answers %s at enqueue leaves no draft waiting".
- **#2 fixed:** `promptsIn` NFKC-normalises both the prompts and the text before matching. Test: classifyAnswer.test.ts, "a prompt with an ellipsis or full-width letters…".
- **#3 accepted by the user as a known gap** (no holdout or eval report; 26/26 was scored on the tuning set).
- **#4 open:** renumber ADR 0014 at the merge with main.
- Unit suite 913/913, lint and tsc clean. Both new tests were red before the fix.
