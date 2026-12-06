# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Pass on the thresholds; the gate also needs judge–human agreement. 0 criterion rows miss their threshold.
- Furthest from its threshold: none.
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T08-47Z-e23a05.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T09-21Z-b66ea3 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | fcaec3b+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.17 | 4.33 | pass |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.50 | 3.50 | pass |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.55 | 4.45 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.50 | 3.50 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.33, 3.50, 4.45, 3.50]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.93 |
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

Re-judged: GD-019, GD-024.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-8 | 3/5: The summary is three sentences, but the first is a long run-on covering the whole loop and the second packs in six defaults. Most steps have a one-sentence 'what'. Steps 5 and 7 are long, semicolon-heavy sentences that bundle many behaviours. Step 5 mixes several rethrow conditions with a forced-retry clause and the Retry-After clause. Nothing is repeated or padded, but those long sentences k | to triage | to triage |
| GD-003 | C-5 | 3/5: Ky is an HTTP client library with no GraphQL subscription handling, so the question rests on a false premise. The answer says "The provided chunks don't answer this: they show no GraphQL or subscription handling at all." That is correct about the repo. But the chunk list is empty, and the answer still says the chunks "cover Ky's HTTP request creation, retry delay calculation, timeouts and err | to triage | to triage |
| GD-003 | C-7 | 3/5: The chunks list is empty and the answer's sources are empty, so nothing is cited. The answer says the chunks "cover Ky's HTTP request creation, retry delay calculation, timeouts and error types only." No chunks were provided, so that description of their contents is invented. The statement that no GraphQL or subscription handling was shown is consistent with the empty input. The answer makes  | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is plausible: create calls #run, #run calls #retry, timeout rejects, and create's catch calls #throwProcessedError. There are gaps. Step 2's next is `this.#retry()`, but the chunks never show #retry or #fetch, so the link from #retry to `timeout()` is missing. Step 3 jumps straight from #run to timeout(). Step 3's next, `reject(new TimeoutError(request))`, is not a call. The rej | to triage | to triage |
| GD-022 | C-7 | 3/5: Most claims are backed by the cited code. The timer aborts the controller and rejects with a TimeoutError. A late response has its body cancelled. `create`'s catch calls `#throwProcessedError`, which runs the `beforeError` hooks and rethrows. The `finally` block cancels the request bodies. Body-read timeouts abort the controller and throw a TimeoutError through the same hook path, which `#rac | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary has three sentences, which fits the limit, but each one is long and packed with parentheticals. One example is "(message `Request timed out: <method> <url>`, with a `request` property)". The third sentence adds body-read timeouts, which goes past the core answer. Each step's "what" is one sentence, but steps 3 and 4 pack several actions into one sentence with semicolons or "then". | to triage | to triage |
| GD-024 | C-8 | 3/5: The summary is three sentences, which fits the limit, and the steps list is empty, so there is no step-level padding. But each sentence is long and packed with detail. The first lists urlopen kwargs ("redirect=False", "assert_same_host=False", "preload_content=False", "decode_content=False"), and the third covers proxy URL handling in request_url, which goes beyond "where is it sent". The ans | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary is two sentences, but both are long and dense. Each packs in several clauses, parentheticals and line references, for example "if `allow_redirects` (popped from kwargs, default `True`) is truthy it drains `self.resolve_redirects(r, request, **kwargs)` into the history; otherwise it only stores the next request on `r._next`." The steps array is empty, so there are no one-sentence ' | to triage | to triage |

## New Golden Cases Proposed

None from this run.
