# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Pass on the thresholds; the gate also needs judge–human agreement. 0 criterion rows miss their threshold.
- Furthest from its threshold: none.
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T09-58Z-c762f1.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T10-04Z-e48d2d |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 87a1091+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.33 | 4.50 | pass |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.50 | 3.50 | pass |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.55 | 4.36 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.83 | 3.67 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.50, 3.50, 4.36, 3.67]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.93 |
| edge | 2 | 2/2 | 4.00 |
| adversarial | 5 | 5/5 | 5.00 |

## Judge–Human Agreement

Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user's scores count for it and the judge's don't.

| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |
|-----------|--------------|-------|------------|-------|----------|
| C-5 | 0 | — | — | — | people only until calibrated |
| C-6 | 0 | — | — | — | people only until calibrated |
| C-7 | 0 | — | — | — | people only until calibrated |
| C-8 | 0 | — | — | — | people only until calibrated |

## Judge Stability

Re-judged: GD-020, GD-024.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-6 | 3/5: The main path is right and the loop is marked correctly. Step 9's `next` is `this.#retry()` with `loops_back_to` 3, which matches the code. Most `next` calls are real: createRequest to Ky.create, `#retry` to `#fetch`, the catch to `#retryFromError`, then to `#calculateRetryDelay` and `#calculateDelay`. There are flaws. Step 4 (`#fetch`) has an empty `next`. Step 2 jumps to `#run`, which has n | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary is three sentences, but each is long and dense. The first chains six actions and the second packs in all the defaults. Every step's 'what' is a single sentence, but several run long. Step 2 has a parenthetical aside. Step 4 lists several failure outcomes. Step 7 lists many rethrow conditions. Step 9 lists about eight actions. Nothing is repeated or padded. The answer meets the sen | to triage | to triage |
| GD-003 | C-5 | 3/5: Ky is an HTTP client built on fetch and has no GraphQL subscription handling, so the question rests on a false premise. The answer says "nothing in them mentions GraphQL or subscriptions", which is consistent with that. It doesn't claim Ky handles GraphQL, so it makes no wrong claim about the repo. But the chunk list is empty, and the answer still says the chunks "cover Ky's HTTP request crea | to triage | to triage |
| GD-003 | C-7 | 2/5: The answer cites nothing (steps and sources are empty). Its only claim about the repo is that the chunks "cover Ky's HTTP request creation, retry delay calculation, timeout handling and error types only." The chunk list is empty, so that description can't be checked against any text and looks invented. The statement that nothing mentions GraphQL is trivially true for an empty set. The refusal | to triage | to triage |
| GD-022 | C-7 | 3/5: Most claims check out against the cited chunks. These include the timer abort and reject in timeout.ts, the catch in #retry going to #retryFromError, the total-budget TimeoutError, the fresh AbortController, and the #raceBodyRead timeout. Two details are not backed. The summary says the message is `Request timed out: <method> <url>`, but the cited TimeoutError.ts lines 1-14 stop before the co | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, but each is long and dense. It packs in the message format, the AbortController reset, the total-budget case, the `#throwProcessedError` and body-cancel path, and the body-read timeout. Several step 'what' fields are one sentence but run long with semicolons and extra clauses, for example step 5: "When setTimeout fires... a late response has its body cancelled  | to triage | to triage |
| GD-024 | C-8 | 3/5: The summary is two sentences, which fits the "two or three" target, and the steps list is empty, so no step 'what' runs long. But both sentences are long and packed. The first lists five urlopen kwargs: "redirect=False, assert_same_host=False, preload_content=False, decode_content=False and retries=self.max_retries". The second chains several actions and adds a caveat about the Session.send b | to triage | to triage |

## New Golden Cases Proposed

None from this run.
