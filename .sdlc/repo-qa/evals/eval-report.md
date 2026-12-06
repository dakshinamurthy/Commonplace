# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 4 criterion rows miss their threshold.
- Furthest from its threshold: C-1 on dev (55% against 100%).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-05T17-32Z-e0eecc.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T02-58Z-c50ba4 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:e0df05d2ddf2 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 04956f6 |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 55% | 55% | fail |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 55% | 64% | fail |
| C-4 | dev | reported | 45% | 45% | 73% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.50 | 3.67 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.00 | 2.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.18 | 4.36 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.67 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [3.67, 2.00, 4.36, 3.67]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.50 |
| edge | 2 | 1/2 | 3.43 |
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

Re-judged: GD-003, GD-025.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-4 | fails answer.steps.some(s => /retryFromError/.test(s.function)); answer.steps.some((s, i) => s.loopsBackTo > 0 && s.loopsBackTo <= i) | to triage | to triage |
| GD-001 | C-5 | 3/5: The answer correctly describes the retry decision path in Ky.ts: the limit check, forced retry via `ky.retry()`, the methods check, `shouldRetry`, and delay with jitter and `backoffLimit`. It says the trace is partial, and that matches the chunks. It leaves out the defaults (2 retries, the default methods and status codes, the 0.3*2^(n-1) backoff), timeouts not being retried, and Retry-After  | to triage | to triage |
| GD-001 | C-6 | 2/5: The steps follow the real order inside #calculateRetryDelay: the limit check, then NonError.wrap, the forced-retry branch, the methods check, shouldRetry, and #calculateDelay. The answer admits the trace is partial. The caller, the sleep, the beforeRetry hooks and the re-fetch are missing, so the loop back to #retry is never shown. Step 1 starts at a merge validation whose "next" is "Ky#calcu | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary is two sentences, but the second is a long caveat about what the chunks omit. Each step's 'what' is a single sentence, though several are long and chain clauses. The step for lines 706-719 ends with "the rest of the function is cut off in the chunks", and step 3 packs wrapping, forced retry, skipped checks and a returned delay into one sentence. There is some padding: the meta-com | to triage | to triage |
| GD-003 | C-6 | 1/5: The answer has an empty steps list ("steps": []). It says the chunks don't mention GraphQL or subscriptions, and no trace can be given. That is an honest refusal, and it fits a repo like ky that has no GraphQL subscription handling. It invents no calls and gets no order wrong. But there is also no flow to check, so nothing meets the rubric's description of steps linked by real calls with loop | to triage | to triage |
| GD-003 | C-7 | 2/5: The answer cites nothing, and its sources list is empty. It says the chunks "cover Ky's HTTP client behaviour only (hooks such as beforeError/afterResponse, option merging, error type guards, retry delay calculation, and a readme pagination example)". The chunk list it was given is empty, so that description of their contents is invented. The claim that GraphQL or subscriptions don't appear i | to triage | to triage |
| GD-007 | C-1 | no sources | to triage | to triage |
| GD-007 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-007 | C-4 | fails /did not\|didn't/i.test(last sentence of answer.summary) | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-022 | C-6 | 3/5: The answer admits it can't show where the timeout is thrown or where the retry loop is. Its three steps are the TimeoutError constructor, the retry decision block, and #calculateDelay. The chunks support the link from the decision block to `this.#calculateDelay(retry, error)`. The first link, from the constructor to `isTimeoutError(error)`, is not a real call. The constructor does not call it | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary has three sentences, but the first is very long. It packs in the message format, the request property, the file, the rethrow condition and the backoff. The third sentence, which lists what the chunks don't show, is padding. Each step's "what" is one sentence. Steps 1 and 3 add "not in the given chunks" caveats that repeat the summary. The answer is clear, but one part runs long an | to triage | to triage |
| GD-024 | C-5 | 3/5: The answer says the chunks don't show the body of `Session.send`. It says callers pass a `PreparedRequest` to `Session.send(...)`, and that the `BaseAdapter` import hints at a transport adapter. All of this matches the chunks, and nothing in it is false. It doesn't say where the request is actually sent. That is `Session.send`, which looks up the adapter with `get_adapter` and calls `adapter. | to triage | to triage |
| GD-025 | C-5 | 3/5: The main claim, "Requests officially supports Python 3.10+", matches the README chunk. The Python 2.7 drop at 2.28.0 also matches the FAQ chunk. However, the answer says "the FAQ adds that it supports all officially supported Python versions plus recent PyPy releases." The FAQ chunk shown says nothing like that, so this is a fabricated attribution. HISTORY.md only mentions PyPy 3.11 support a | to triage | to triage |
| GD-025 | C-7 | 3/5: The README claim ("Python 3.10+") and the Python 2.7 drop at 2.28.0 are backed by the cited chunks. The answer also says "the FAQ adds that it supports all officially supported Python versions plus recent PyPy releases." The cited FAQ chunk doesn't say that. It only covers dropping Python 2.7 and recommends migrating to a supported Python 3.x version. HISTORY.md loosely supports the PyPy deta | to triage | to triage |
| GD-026 | C-1 | steps given for a question that is not about how something runs | to triage | to triage |
| GD-026 | C-4 | fails answer.steps.length === 0 | to triage | to triage |

## New Golden Cases Proposed

None from this run.
