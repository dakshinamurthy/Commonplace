# Code Review (PR mode, delta): Recipe generator, PR #30

## TL;DR

- **Request Changes, now down to D-2.** The review found 0 Critical open, 2 Major, 5 Minor and 2 Info, plus 1 architecture finding (Critical by rule) fixed during the review. D-1, D-3..D-7 and A-1 are since fixed (unit 659, E2E 235). D-2 stays open: #34 is fixed, but GD-003 and GD-014 fail at head, deferred by the user.
- **Major:**
  - **D-1:** the R-21 fix makes a failed `bootout` stop `remove()` before the plist is deleted. A failed schedule change can then leave a hidden job that runs on a schedule the card says is off, and a bootout failure breaks Delete.
  - **D-2:** C-4 allows no reruns, but GD-009 failed once and was rerun. The records still say every threshold is met, and the full golden set hasn't run at the current head.
- Everything else in the delta was verified: Read per file, every tool checked, the output cap, the write queue, the PDF check and the cross-site loop. No resolved finding from the last review was reopened.

## Scope

- **PR #30**, delta **80f6927..d92b117** (the last independent review covered 80f6927). That's 29 files in 9 commits, plus the ADR and map fix.
- **Review model:** `claude-sonnet-5-5`. The author model is `claude-opus-5-5`.
- **Carried forward unchanged:** R-20 (Info, accepted by D-20).

## CI

- 30f8edb: both checks green.
- 2038fd0 (records only): pending when the review ran.
- d92b117 (ADR and map): not pushed.

## Verdict: Request Changes

## Findings

Every finding is in Stack: `frontend`.

| # | Severity | Status | File | Line | Finding | Fix |
|---|----------|--------|------|------|---------|-----|
| A-1 | Critical (by rule) | Fixed in d92b117 | docs/adr/0011, docs/architecture.md | 12 / 78 | ADR 0011 said Read was limited by `--add-dir`; the code dropped `--add-dir` (R-13) without amending the ADR. The map still said "documents folder only" and "Not yet code-reviewed". | ADR 0011 amended (Read per file, every tool checked as a step runs, and why); map row updated. |
| D-1 | Major | Fixed | server/recipes/launchd.ts; routes.ts | 86-90; 62-66, 42, 104-110 | `remove()` runs bootout before `rm`. Bootout now throws for any exit other than 3 or 113, so the plist stays behind. `turnedOff` logs the error and clears the schedule, which leaves the card Off while a job loads at the next login. `DELETE /saved/:id` and Delete all return 500 and delete nothing. | Fixed: `remove()` deletes the plist in `finally`; install removes its plist on any bootout or bootstrap failure; both delete paths answer 500 launchd. Tests: no plist after a failed bootout; DELETE and Delete all with `bootout:5`. |
| D-2 | Major | Open (deferred by the user) | evals/eval-plan.md vs eval-report.md, progress.yaml | 21 | C-4 is "100% on every run; never rerun". GD-009 failed its wording check in `r6-classifier` and was then rerun 3/3. The records say every threshold is met and the lane is complete. The full set last ran at 8606d21; since then only the Chrome trio and the r6 run have run. | Issue #34 fixed (GD-009 5/5). The full set at 1b087b5 failed GD-003 (asked for a library card number, C-2) and GD-014 ("Read post" raised, C-3); the user chose "Not now" on 2026-12-05; logged as issues #35 (GD-003) and #36 (GD-014). |
| D-3 | Minor | Fixed | src/recipes/classify.ts | 38-45 | The new words cause false asks: "Creates a ranked summary", "time-saving tips", "click-through rate", "share prices", "transfer windows", "Enter the keyword in the search box". | Fixed: rate, price, windows, tips and fees name things; a hyphen-joined word describes; "create a summary/list/report" makes the answer. "Enter the keyword in the search box" still asks (a reading pipe has no tool that types). |
| D-4 | Minor | Fixed | src/ui/recipes/useRun.ts | 52-69 | A run that answers 404 every time (deleted elsewhere) polls every second forever. | Fixed: `getRun` turns the helper's 404 into "This run is gone."; the card drops the run and stops polling. Unit and E2E tests. |
| D-5 | Minor | Fixed | server/recipes/routes.ts | 178-184 | The 409 check and the run's first save are separated by awaits, so two near-simultaneous starts both succeed. | Fixed: `Runs.start` holds an in-process set of recipes being started; a second start answers 409. |
| D-6 | Minor | Fixed | server/recipes/routes.ts | 84-110 | When `install` fails before touching the old job (`claude` not found), `turnedOff` still removes a working schedule. | Fixed: `LaunchdError.jobChanged` says whether the old job came down; only then is the schedule cleared. |
| D-7 | Minor | Fixed | server/recipes/store.ts; runs.ts | 113-122; 99-108 | Pruning sorts by start time, so a long run that ends late can be pruned as it's written. A prune error fails a save that succeeded. A run deleted mid-answer stays `running` until the 2 h limit. | Fixed: prune by `updatedAt`, never the run just saved; a prune error is logged and the save stands. The deleted-mid-answer ghost (D-19 settles it in 2 h) is left as is. |
| D-8 | Info | Open | server/recipes/claude.ts | 129-171 | The fail-closed tool check will stop every run if a Claude Code update adds a built-in tool. Intended, but nothing tells the user which version is running. | Show `claude --version` in the error or the runbook. |
| D-9 | Info | Open | server/recipes/noAgency.test.ts | 16-17 | The `exec(` pattern also matches `regex.exec(`. It's a weak, file-list-only grep test. | Tighten the pattern when it next changes. |

## Prior findings in the delta

- **Verified:** R-1..R-5, R-8, R-10..R-14, R-16, R-19, RR-1..RR-4.
- **Partly verified:** R-9 (D-5), R-15 (D-4), R-17 (D-7), R-21 (only on the schedule route; D-1).
- **Not verified:** R-18 (D-1, D-6) and R-6 (D-3, D-2).

## Security-review findings

The delta keeps F-1 (lockdown), F-2 (tools by kind, now also per file and every tool checked), F-3 (untrusted data), F-4 (only an explicit yes), F-7 (cross-site, now tested on all 10 changing routes) and F-9 (no prompt text in logs). None is weakened.

## Evals and verification

- **Evals:** the Chrome cases pass 3/3 at 64e2ccc. `r6-classifier` passes 12/13, with GD-009's wording check failing (D-2).
- **Tests:** unit 653; E2E 233, with `recipes.spec` 26/26 after the last change.
- **CI:** green at 30f8edb.
