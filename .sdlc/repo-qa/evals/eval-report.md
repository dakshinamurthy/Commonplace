# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 2 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on dev (3.00 against ≥ 3.5).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T04-32Z-9b0a7d.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T04-37Z-8bae27 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:0ff3bf270f10 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | d582bf5 |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.00 | 4.00 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.55 | 4.09 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.67 | 3.67 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.00, 3.00, 4.09, 3.67]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.57 |
| edge | 2 | 2/2 | 3.67 |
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

Re-judged: GD-001, GD-007.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-6 | 3/5: The main path is right: #retry calls #fetch, a catch calls #retryFromError, then #calculateRetryDelay, then #calculateDelay, and finally #retryFromError calls #retry again. The loop is marked `loops_back_to: 1`, but that is ambiguous. #retry appears at index 0 and index 2, and index 1 is #fetch, so the loop target is probably wrong. The #fetch step has an empty `next`, and so does #calculateD | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary is three sentences, which fits the limit, but each one is long and dense. The third sentence lists five header names and several caps, so it is not plain. Every step's "what" is a single sentence, but several run long as compound sentences. Examples are the #calculateRetryDelay step and the final #retryFromError step. The answer is clear and doesn't repeat itself much. One part ru | to triage | to triage |
| GD-003 | C-7 | 1/5: The chunk list given to the answer is empty, yet the summary says the chunks "cover Ky's HTTP request creation, retry delay calculation, timeout handling and error types only." No chunks were provided, so none of that can be checked. The answer cites no sources and has no steps. Its claim that nothing deals with GraphQL fits an empty input, but the description of the chunk contents is invente | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is mostly right: create calls #run, which leads toward timeout(), whose reject goes to the catch in create, then #throwProcessedError. The answer admits a gap: "the chunks do not show the code between `#run` and `timeout()`". Step 2 lists `this.#retry()` as its next call, but step 3 does not follow from it by a shown call. The `timeout()` step's next, `reject(new TimeoutError(re | to triage | to triage |
| GD-022 | C-7 | 3/5: Most claims are backed by the cited chunks. In timeout(), the timer aborts the controller, rejects with TimeoutError, and cancels a late response body. #throwProcessedError runs the beforeError hooks and rethrows. The finally block in create cancels the request bodies. Body-read timeouts abort and throw TimeoutError. The answer also admits the chunks don't show the code between #run and timeo | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, but each is long and packed with parentheticals and semicolons. It includes the message format, a tangent about body-read timeouts, and a caveat that "the chunks do not show the code between `#run` and `timeout()`". Most step "what" fields are one sentence, but the timeout step chains five actions in one sentence. The `create` function also appears twice as sep | to triage | to triage |
| GD-025 | C-5 | 3/5: The answer says the chunks don't state the supported Python versions, and that is true because the only chunk is help.py's _implementation. Its description of that function matches the code: it reports CPython and PyPy, guesses for Jython and IronPython, and uses 3.10.3 as an example. One claim is not supported by the chunk. The answer says the code uses `X \| None` type syntax, but the chunk | to triage | to triage |
| GD-025 | C-7 | 3/5: The answer correctly says the chunk doesn't state supported Python versions. Its claims about `_implementation` match the chunk: it reports CPython and PyPy, guesses for Jython and IronPython, and gives CPython 3.10.3 as an example. One claim is not backed: "the code uses `X \| None` type syntax". The chunk has no such syntax, only `# type: ignore` comments and an f-string. That detail is inv | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary has three sentences, which fits the "two or three" limit. But the first sentence is very long and packs in several clauses, such as the `r._next` detail. The third sentence repeats the `allow_redirects` default of `True`, which the first sentence already mentions. The steps array is empty, so there are no one-sentence 'what' lines to check. The answer is clear, but one part runs l | to triage | to triage |

## New Golden Cases Proposed

None from this run.
