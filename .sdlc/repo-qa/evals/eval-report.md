# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 2 criterion rows miss their threshold.
- Furthest from its threshold: C-6 on dev (3.00 against ≥ 3.5).
- Compared with: baseline 2026-12-06T12-02Z-e600da, previous run 2026-12-07T08-01Z-8e6d6c.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-07T08-07Z-d74bf4 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-opus-5-5 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | fa91f47+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 100% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 100% | 100% | 100% | pass |
| C-4 | dev | reported | 100% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.50 | 4.50 | pass |
| C-6 | dev | ≥ 3.5 | 4.00 | 3.00 | 3.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.73 | 4.73 | 4.82 | pass |
| C-8 | dev | ≥ 3.5 | 3.67 | 3.17 | 3.17 | fail |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.50, 3.00, 4.82, 3.17]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.64 |
| edge | 2 | 2/2 | 4.83 |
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

Re-judged: GD-003, GD-024.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-6 | 3/5: The main path is real: #retry calls #fetch, a failure goes to #retryFromError, which calls #calculateRetryDelay and then #calculateDelay. After the delay and beforeRetry hooks, #retryFromError calls #retry again, and the final step loops back to step 1 (#retry), which is the right place. Some links are loose. Step 2's "next" is "new NetworkError(...)", a throw rather than a call that leads to | to triage | to triage |
| GD-001 | C-8 | 2/5: The summary runs six sentences, not two or three. It restates the function flow and then adds defaults, backoff and Retry-After details. Several steps' "what" fields break the one-sentence rule. Step 2 has two sentences, and step 7 has four ("Throws TimeoutError if the wait would use up the total timeout; otherwise it waits. It then gives the request a fresh abort signal... Next it runs the b | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is real: create calls #run, #run calls #retry, #retry calls #fetch, #fetch calls timeout, and timeout rejects with TimeoutError. After that the flow is weak. Step 5 jumps to step 6 (#retryFromError), but the rejection reaches it through #fetch's catch, which rethrows, and then #retry's catch. The answer doesn't show that hop. Step 5's 'next' is `reject(new TimeoutError(request)) | to triage | to triage |
| GD-022 | C-7 | 3/5: Most claims are backed by the cited chunks. The timer in timeout() aborts and rejects with TimeoutError. A late response has its body cancelled. #retryFromError throws TimeoutError when the totalTimeout budget is used up or the delay would use all of it. #raceBodyRead aborts and throws TimeoutError. Some details are not in the cited text. The message format "Request timed out: <METHOD> <URL>" | to triage | to triage |
| GD-022 | C-8 | 2/5: The summary has five sentences, not two or three. The last two add late-response body cancellation and body-read timeout details that go past the core answer. Steps 4, 5 and 6 each have a "what" of two sentences instead of one. Steps 1 to 3 are single sentences. The content is clear and mostly not repetitive, but it is longer than the anchor asks for. | to triage | to triage |
| GD-024 | C-8 | 2/5: The summary runs to five sentences, not two or three. It also adds detail the question didn't need: the connection selection and `request_url` proxy logic, plus a list of urlopen kwargs. It says "Session.send itself isn't in the provided code", which is a useful caveat, but it makes the answer longer. The steps array is empty, so the 'one sentence per step' part can't be checked. The answer i | to triage | to triage |

## New Golden Cases Proposed

None from this run.
