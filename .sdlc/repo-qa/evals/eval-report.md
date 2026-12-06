# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 2 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on dev (3.00 against ≥ 3.5).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T04-27Z-4d8b9b.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T04-32Z-9b0a7d |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:2e2d179ae6a0 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 5bc01f4 |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 82% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.33 | 4.00 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.27 | 4.55 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 4.17 | 3.67 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.00, 3.00, 4.55, 3.67]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.86 |
| edge | 2 | 2/2 | 3.83 |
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

Re-judged: GD-024, GD-026.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-6 | 3/5: The main path is real: #retry calls #fetch, a catch calls #retryFromError, which calls #calculateRetryDelay, which calls #calculateDelay. The tail of #retryFromError then calls #retry again, and the last step's loops_back_to of 1 targets #retry, which is the right loop. There are flaws, though. Step 2 (#fetch) has an empty 'next'. Step 6 (#calculateDelay) also has an empty 'next', and its loo | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary is three sentences, but each is very long and packed with clauses. The second sentence alone lists the limit, the methods, three error types, the 413 rule, the shouldRetry override and forced retry. Each step's 'what' is one sentence, but the #calculateRetryDelay and #retryFromError steps are long run-ons that list many actions. Nothing is repeated or padded, and the sentence coun | to triage | to triage |
| GD-003 | C-7 | 2/5: The chunk list is empty, so the answer's account of what the chunks cover can't be checked. The answer says "They cover Ky's HTTP request creation, retry delay calculation, timeout racing, error types and type guards, plus a readme section on pagination." That describes content that wasn't provided, so it looks invented. The claim that "nothing in them deals with GraphQL or subscriptions" hol | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is plausible: create → #run → timeout → TimeoutError → catch in create → cancelBody. But the trace has gaps. Step 1's next is `ky.#run()`, and no step covers how #run reaches `timeout()` (for example #fetch), so the link from step 1 to step 2 isn't a shown call. Step 3 has an empty `next` and `loops_back_to: 2`, which is an odd return marker. The rejection is shown going back to | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary has three sentences, but they are long and packed with detail, such as the message format and the total-timeout `.json()` case. Each step's 'what' is one sentence. Several run long, though. The timeout step ("Races fetch against a setTimeout... cancels the body of any late response, and clears the timer in finally") strings many actions together. The TimeoutError step adds a trail | to triage | to triage |
| GD-024 | C-8 | 3/5: The summary has three sentences and steps is empty, so no step is padded. The first sentence is short. The second is long and lists four kwargs ("redirect=False, assert_same_host=False, preload_content=False and decode_content=False"). The third adds request_url proxy and SOCKS detail that the question didn't ask for. The answer is clear and within three sentences, but two of them run long wi | to triage | to triage |

## New Golden Cases Proposed

None from this run.
