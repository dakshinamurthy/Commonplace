# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Pass on the thresholds; the gate also needs judge–human agreement. 0 criterion rows miss their threshold.
- Furthest from its threshold: none.
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T10-16Z-c951e3.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T12-02Z-e600da |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 98ac34c+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | — | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | — | 100% | pass |
| C-3 | dev | 100% | 55% | — | 100% | pass |
| C-4 | dev | reported | 45% | — | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | — | 4.50 | pass |
| C-6 | dev | ≥ 3.5 | 3.00 | — | 4.00 | pass |
| C-7 | dev | ≥ 4.0 | 4.18 | — | 4.73 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | — | 3.67 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.50, 4.00, 4.73, 3.67]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 4.36 |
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

Re-judged: GD-007, GD-026.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-003 | C-7 | 2/5: The chunk list is empty, so the answer had nothing to cite. Its claim that "nothing in them deals with GraphQL subscriptions" is trivially true. Its description of what the chunks "cover" (`Ky.create`, `#calculateRetryDelay`, `NetworkError`, `TimeoutError`) is invented, because none of those appear in any supplied text. The `steps` and `sources` fields are empty, so no claim cites anything. T | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, which fits the limit. But each sentence is very long and packed with detail, such as "a response that arrives afterwards has its body cancelled" and "cancels the request bodies in its `finally`". Several steps run past one plain sentence. Step 1 uses a semicolon, step 5 packs in three actions, and step 7 uses a colon and a semicolon. There is also some repetiti | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary is three sentences, which fits the limit, but each sentence is long and dense. It includes the status code list, the `TooManyRedirects` limit and the `allow_redirects`/`r._next` behaviour. The question only asked where the decision is made, so the max-redirects and `_next` details are extra. The steps array is empty, so there are no step sentences to judge. The answer is clear and | to triage | to triage |

## New Golden Cases Proposed

None from this run.
