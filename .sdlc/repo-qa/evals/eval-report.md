# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 1 criterion rows miss their threshold.
- Furthest from its threshold: C-5 on dev (4.17 against ≥ 4.0).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T08-43Z-290f5e.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T08-47Z-e23a05 |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:372dfe7430b5 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | ccffcc5+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 91% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 91% | 100% | pass |
| C-4 | dev | reported | 45% | 82% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 3.83 | 4.17 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.50 | 3.50 | pass |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.73 | 4.55 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.33 | 3.50 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.17, 3.50, 4.55, 3.50]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.86 |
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

Re-judged: GD-003, GD-020.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-8 | 3/5: The summary is three sentences, but each one is very long. They are dense with semicolons, backticked identifiers and parenthetical conditions, so they are not plain. Most step 'what' fields are one sentence. Steps 5 and 7 are long single sentences with many clauses, for example "Rethrows the error if the retry limit is reached, the method is not retriable, shouldRetry returns false...". Step | to triage | to triage |
| GD-003 | C-7 | 2/5: The answer cites nothing, and the chunk list it was given is empty. It says the chunks "cover Ky's HTTP request creation, retry delay calculation, timeouts and error types", but no chunks exist to show that, so the description is invented. The core point that no GraphQL subscription handling appears is trivially true and probably true of Ky itself, but the answer misdescribes its evidence. | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is mostly right: create, then #run, then #retry, then timeout, then TimeoutError, then the catch in create, then #throwProcessedError. There are three problems. Step 2 admits that intermediate code isn't shown, because #retry and #fetch are skipped. Step 4 treats the TimeoutError constructor as a separate step, but it is only invoked from the timer callback in step 3. Step 5 lis | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, but each is long and packed with parentheticals. For example: "aborts the request's AbortController and rejects with a `TimeoutError` ("Request timed out: <method> <url>", carrying `request`); a response that arrives afterwards is discarded and its body cancelled." Each step's 'what' is a single sentence, but several are compound. Step 3 chains five actions, an | to triage | to triage |
| GD-024 | C-8 | 3/5: The summary is three sentences, which fits the limit, and the steps array is empty, so there are no step 'what' sentences to judge. Each sentence is long and carries detail the question didn't ask for. The first lists urlopen kwargs ("redirect=False, assert_same_host=False, preload_content=False, decode_content=False and retries=self.max_retries"). The third sentence, about request_url, is a  | to triage | to triage |
| GD-025 | C-5 | 3/5: The answer says the chunks don't state the supported Python versions and that no packaging metadata is included. That is accurate, because the chunks only show help.py and sessions.py. Its description of `_implementation()` as reporting the running interpreter matches the code. The hint about `X \| None` annotations is reasonable and correctly labelled as indirect. The answer states nothing f | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary is three sentences, which fits the limit, but each one is long and packed with parentheticals and file:line citations. The citations also repeat what the sources list already gives. The `allow_redirects` default of `True` is mentioned in the first sentence ("default `True`") and again in the last. Steps are empty, so there are no 'what' lines to judge. The answer is clear, but the | to triage | to triage |

## New Golden Cases Proposed

None from this run.
