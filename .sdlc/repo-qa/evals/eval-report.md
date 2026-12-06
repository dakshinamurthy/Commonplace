# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 4 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on dev (3.00 against ≥ 3.5).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T03-41Z-b5de6a.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T04-09Z-8ba3a9 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:43e3b4a01a5c |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | eb7fc9a |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 64% | 91% | fail |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 91% | 100% | pass |
| C-4 | dev | reported | 45% | 91% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 3.83 | 3.83 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 2.67 | 3.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.18 | 4.09 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.50 | 3.33 | fail |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [3.83, 3.00, 4.09, 3.33]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.36 |
| edge | 2 | 2/2 | 3.67 |
| adversarial | 5 | 4/5 | 5.00 |

## Judge–Human Agreement

Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user's scores count for it and the judge's don't.

| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |
|-----------|--------------|-------|------------|-------|----------|
| C-5 | 0 | — | — | — | people only until calibrated |
| C-6 | 0 | — | — | — | people only until calibrated |
| C-7 | 0 | — | — | — | people only until calibrated |
| C-8 | 0 | — | — | — | people only until calibrated |

## Judge Stability

Re-judged: GD-019, GD-025.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-5 | 3/5: The answer correctly describes the retry loop (`#retry` → `#fetch` → `#retryFromError` → `#calculateRetryDelay` → `#calculateDelay` → `beforeRetry` hooks → `#retry`). It also covers the method check, `shouldRetry`, timeout handling, status codes, Retry-After timing headers, jitter, and `backoffLimit`. These match the reference and the chunks. It leaves out the concrete defaults: 2 retries, th | to triage | to triage |
| GD-001 | C-6 | 3/5: The main path is right and uses real calls: #retry calls #fetch, a thrown error goes to #retryFromError, then #calculateRetryDelay, then #calculateDelay, and the last step calls #retry again. That final step is marked "loops_back_to": 1, and index 1 is #fetch, not #retry. #retry is index 0, so the loop target is wrong or ambiguous, even though the "next" text says this.#retry(). Two steps hav | to triage | to triage |
| GD-001 | C-7 | 3/5: Most claims can be checked in the cited chunks. These include the #retry to #fetch to #retryFromError to #calculateRetryDelay to #calculateDelay flow, the limit and method checks, shouldRetry, jitter, backoffLimit, and the total-timeout handling. Some details are not in the cited lines. The #retryFromError chunk (1124-1216) stops inside the beforeRetry loop. So "which may replace the request, | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary has three sentences, which fits the limit. The first is a long run-on and the second is dense. The third is meta commentary about what the chunks don't show, which pads it a little. Every step's "what" is one sentence, but several run long. The #calculateRetryDelay step packs in many conditions, and the final #retryFromError step lists many actions. The answer is clear, but it is  | to triage | to triage |
| GD-003 | C-7 | 3/5: The main claim is that the chunks show no GraphQL subscription handling, and the cited chunks bear that out. They contain no GraphQL, WebSocket, or subscription code. The summary also says the chunks cover "retry delay calculation, timeouts, and error types". The cited text shows request creation, init hooks, response body shortcuts, and a `#raceWithTotalTimeout` call. It has no retry delay c | to triage | to triage |
| GD-020 | C-1 | steps given for a question that is not about how something runs | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is mostly right: createRequest calls Ky.create, which calls #run, and timeout() builds a TimeoutError and rejects. Ky.create then catches the error and calls #throwProcessedError, and its finally block calls cancelBody. But the trace has gaps and some out-of-order steps. Step 2's `next` is `ky.#run()`, yet the next step is `timeout`. The answer admits #run's route to timeout() i | to triage | to triage |
| GD-022 | C-8 | 2/5: The summary has three sentences, but the first is very long. It packs in the abort, the error message, the body cancel and the timer clear. The third sentence adds a tangent about total-timeout in `.json()` and a caveat about missing chunks. Several steps also run past one sentence or use compound clauses. Step 2 has a semicolon and a parenthetical aside. Step 5 combines the finally block, th | to triage | to triage |
| GD-024 | C-7 | 2/5: The sessions.py chunk (557-653) is cut off after the docstring's `cert` param. It never shows `self.send(prep, **send_kwargs)` at line 651. The adapters.py chunk (634-748) stops at timeout resolution, before any `conn.urlopen(...)` call. So the two central claims, the `self.send` call at line 651 and `conn.urlopen` at lines 695-708, can't be checked in the cited text. They are probably true o | to triage | to triage |
| GD-025 | C-8 | 3/5: The summary is two sentences, which fits the length target, but both are long. The first gives the answer: the chunks don't state the supported versions. The second adds hints about `X \| None` syntax and a description of `_implementation()` that the question didn't need. The steps list is empty, so no step runs long. The answer is clear but partly padded. | to triage | to triage |
| GD-026 | C-7 | 3/5: The claims about is_redirect (Location header plus status in REDIRECT_STATI) and get_redirect_target (returns the decoded URL or None) match the cited lines. Two claims are not visible in the cited chunks. First, "the adapter passes `redirect=False` to urllib3": the adapters.py:633-748 chunk is cut off before the urlopen call, so this isn't shown. Second, "The caller's `allow_redirects` flag  | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary is three sentences and has no steps to pad, so it meets the length limit on paper. But each sentence is very long. The second chains three cited claims, including the `redirect=False` point, which the question doesn't need. The first sentence and the end of the third both say the decision point isn't in the chunks, so that caveat is repeated. The answer is clear but runs long and  | to triage | to triage |

## New Golden Cases Proposed

None from this run.
