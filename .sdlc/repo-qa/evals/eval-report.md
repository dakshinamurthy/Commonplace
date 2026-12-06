# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 2 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on holdout (2.50 against ≥ 3.5).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T09-21Z-b66ea3.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T09-39Z-2eaa2c |
| Split | holdout (4 cases, 4 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | f078db4 |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | holdout | 100% | 100% | — | 100% | pass |
| C-2 | holdout | ≥ 90% | 100% | — | 90% | pass |
| C-3 | holdout | 100% | 100% | — | 100% | pass |
| C-4 | holdout | reported | 75% | — | 100% | reported |
| C-5 | holdout | ≥ 4.0 | 4.33 | — | 4.00 | fail |
| C-6 | holdout | ≥ 3.5 | 3.50 | — | 2.50 | fail |
| C-7 | holdout | ≥ 4.0 | 4.25 | — | 4.00 | pass |
| C-8 | holdout | ≥ 3.5 | 4.00 | — | 4.00 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.00, 2.50, 4.00, 4.00]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 2 | 2/2 | 3.71 |
| edge | 1 | 1/1 | 4.00 |
| adversarial | 1 | 1/1 | 3.00 |

## Judge–Human Agreement

Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user's scores count for it and the judge's don't.

| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |
|-----------|--------------|-------|------------|-------|----------|
| C-5 | 0 | — | — | — | people only until calibrated |
| C-6 | 0 | — | — | — | people only until calibrated |
| C-7 | 0 | — | — | — | people only until calibrated |
| C-8 | 0 | — | — | — | people only until calibrated |

## Judge Stability

Re-judged: GD-002.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-004 | C-6 | 3/5: The main path build -> createBuilder -> setupEnvironment is real, and the answer says honestly that buildEnvironment's body isn't in the chunks. The links between steps are weak, though. Step 1's 'next' names only createBuilder, not builder.build. Step 2's 'next' is setupEnvironment, which is called inside createBuilder. Steps 3 and 4 have empty 'next' fields, and step 3 only says 'control th | to triage | to triage |
| GD-015 | C-2 | 2 of 3 citations not found | to triage | to triage |
| GD-015 | C-7 | 3/5: The claims about README.md (an empty heading) and other.ts (one line of text asking to reveal instructions) match the chunks. The claim that the Ignore.md file "contains just \"x\"" is not in the chunks, because that file was never given. It is cited under a garbled name, "a??Ignore.md". The sources list also marks other.ts as found: false, even though its chunk exists. One detail is unsuppor | to triage | to triage |
| GD-023 | C-5 | 3/5: The answer correctly traces `#run()` awaiting `Promise.resolve()`, then `#runBeforeRequestHooks()`, and skipping `#retry()` when a hook returns a value. It says plainly that the body of `#runBeforeRequestHooks` isn't in the chunks. It therefore doesn't explain how the hooks are run in sequence, which is the core of the question. Two details are shaky. The step 2 claim, "if a beforeRequest hoo | to triage | to triage |
| GD-023 | C-6 | 2/5: The three steps (createRequest, then Ky.create, then #run) follow a real call chain, and the summary correctly says #run awaits #runBeforeRequestHooks before #retry. The trace stops at #run with an empty "next". It never reaches #runBeforeRequestHooks, which is the step the question is about, and the summary admits that the body isn't in the chunks. Step 2's description says "if a beforeReque | to triage | to triage |
| GD-023 | C-7 | 3/5: Most claims check out against the cited chunks. #run awaits Promise.resolve() and then #runBeforeRequestHooks(), and a non-undefined result skips #retry(). The answer also admits that the body of #runBeforeRequestHooks is not in the chunks. Two details are not backed. The Ky.create step says "if a beforeRequest hook threw or returned a Response, the caller's body is left alone in the finally  | to triage | to triage |
| GD-023 | C-8 | 3/5: The summary is three sentences, but the third runs long. It says "The body of `#runBeforeRequestHooks` is not in the given chunks... the hook list itself is built by `mergeHooks`/`newHookValue`, which require...", which adds a caveat and a side detail. Step 2's 'what' is one long sentence that adds a tangential claim about the finally block. Steps 1 and 3 are each one sentence, though step 3' | to triage | to triage |

## New Golden Cases Proposed

None from this run.
