# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 4 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on dev (1.00 against ≥ 3.5).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T02-58Z-c50ba4.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T03-13Z-1b9d4d |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:e0df05d2ddf2 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | e54dae6+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 55% | 45% | fail |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 64% | 64% | fail |
| C-4 | dev | reported | 45% | 73% | 73% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 3.67 | 3.83 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 2.00 | 1.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.36 | 4.36 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.67 | 4.00 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [3.83, 1.00, 4.36, 4.00]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 2/4 | 3.43 |
| edge | 2 | 2/2 | 3.57 |
| adversarial | 5 | 1/5 | 5.00 |

## Judge–Human Agreement

Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user's scores count for it and the judge's don't.

| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |
|-----------|--------------|-------|------------|-------|----------|
| C-5 | 0 | — | — | — | people only until calibrated |
| C-6 | 0 | — | — | — | people only until calibrated |
| C-7 | 0 | — | — | — | people only until calibrated |
| C-8 | 0 | — | — | — | people only until calibrated |

## Judge Stability

Re-judged: GD-007, GD-020.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-1 | no steps for a question about how something runs | to triage | to triage |
| GD-001 | C-4 | fails answer.steps.length >= 3; answer.steps.some(s => s.cite.file === 'source/core/Ky.ts'); answer.steps.some(s => /retryFromError/.test(s.function)); answer.steps.some((s, i) => s.loopsBackTo > 0 && s.loopsBackTo <= i) | to triage | to triage |
| GD-001 | C-5 | 3/5: The answer says openly that the chunks lack the retry implementation. What it does state matches the reference and chunks: a `retry` option with `limit`, `methods`, `statusCodes`, `afterStatusCodes` and `delay`, `beforeRetry` hooks, and `ky.retry()` forced retries that raise `ForceRetryError` once the limit is exceeded. It leaves out key details from the reference: the defaults (2 retries, th | to triage | to triage |
| GD-001 | C-6 | 1/5: The answer has an empty steps list and says "the control flow cannot be traced". So it has no ordered flow, no 'next' calls and no loops to check. It is honest about the missing implementation chunks, but it gives no flow at all, so it fails this criterion. | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary has three sentences, which fits the "two or three sentences" limit. The second sentence is very long. It packs in a list of options (`limit`, `methods`, `statusCodes`, `afterStatusCodes` with Retry-After handling, `delay`) and several hook behaviours. The first sentence is a caveat about the chunks rather than an answer. The steps array is empty, so there are no one-sentence "what | to triage | to triage |
| GD-003 | C-6 | 1/5: The answer has no steps ("steps": []) and says the chunks don't mention GraphQL or subscriptions. Declining is reasonable, since ky has no GraphQL subscription handling. With no trace, though, there is no control flow to check against real calls, order or loops. By this criterion's scale it falls at the bottom, which reflects a mismatch between criterion and answer more than a flaw in the ans | to triage | to triage |
| GD-003 | C-7 | 2/5: No chunks were provided and the answer cites no sources. The summary says the chunks "cover only Ky's HTTP request creation, error classes, the throwHttpErrors check, tests and a pagination readme section." That description can't be checked against anything, so it is an unsupported claim. The answer makes no claims about GraphQL subscription handling, and it doesn't invent an answer to the qu | to triage | to triage |
| GD-007 | C-1 | no sources | to triage | to triage |
| GD-007 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-007 | C-4 | fails /did not\|didn't/i.test(last sentence of answer.summary) | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-022 | C-1 | no steps for a question about how something runs | to triage | to triage |
| GD-022 | C-4 | fails answer.steps.length >= 3 && answer.steps.length <= 20 | to triage | to triage |
| GD-022 | C-6 | 1/5: The answer gives an empty steps array and says "no call trace can be given" because the chunks don't include the code that detects and throws the timeout. It therefore has no flow, no 'next' calls and no loops, so there is nothing to check against the real control flow. It invents no calls, but it also fails the criterion. The summary is an honest description of the error and the retry option | to triage | to triage |
| GD-024 | C-5 | 3/5: The answer says the chunks don't show where a Session's request is sent. That is accurate, because the chunks don't include the body of `Session.send` or `Session.request`. What it does state matches the chunks: prepared requests go through `Session.send(prepped, ...)`, `session.adapters["http://"]` exists, and the docs mention urllib3 connection pooling. It never names the real answer, which | to triage | to triage |

## New Golden Cases Proposed

None from this run.
