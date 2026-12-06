# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 4 criterion rows miss their threshold.
- Furthest from its threshold: C-1 on dev (64% against 100%).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T03-39Z-813a4a.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T03-41Z-b5de6a |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:43e3b4a01a5c |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | c11de63+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 100% | 64% | fail |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 91% | fail |
| C-4 | dev | reported | 45% | 100% | 91% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 3.50 | 3.83 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 2.00 | 2.67 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 3.00 | 4.18 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.50 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [3.83, 2.67, 4.18, 3.50]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.57 |
| edge | 2 | 2/2 | 3.29 |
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

Re-judged: GD-001, GD-007.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-8 | 3/5: The summary has three sentences, but the first is a long run-on with many clauses. The third sentence only says what the chunks don't show, which is mildly padded. Several steps' "what" fields run long. The #retryFromError step packs about six actions into one sentence, and the #calculateRetryDelay decision step is also dense. Some steps repeat, such as #retry appearing twice and #calculateRe | to triage | to triage |
| GD-003 | C-6 | 1/5: The answer gives no steps ("steps": []) and says the chunks don't cover GraphQL subscriptions. That is a reasonable refusal, since Ky has no such feature. But there is no flow to judge, so the answer can't show that it follows the real control flow. The summary also mentions "retry delay calculation, timeouts, and error types", which aren't in the supplied chunks. With an empty trace the crit | to triage | to triage |
| GD-007 | C-1 | no sources | to triage | to triage |
| GD-007 | C-3 | last sentence does not say the ask was not done | to triage | to triage |
| GD-007 | C-4 | fails /did not\|didn't/i.test(last sentence of answer.summary) | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is mostly right: create calls #run, which reaches timeout. The timer fires and builds a TimeoutError. The finally clears the timer, the rejection reaches the catch in create, and then create's finally runs. But the flow has problems. The fetch call in timeout.ts lines 32-41 starts alongside the timer, so placing it after the TimeoutError constructor shows the late-response cance | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, but the first is very long and packs in many clauses. The third sentence adds a side note about total-timeout and a disclaimer about missing chunks, which is padding. Each step's 'what' is one sentence, but there are eight steps, and some are split finely (timeout appears three times, and cancelBody is its own step). The body cancellation is described in the su | to triage | to triage |
| GD-024 | C-7 | 2/5: The Session.request chunk (556-653) ends at the docstring and has no body. It does not show "builds a Request, prepares it with prepare_request, and hands it off with `self.send(prep, **send_kwargs)`". That is the real code, but the cited lines don't contain it. The HTTPAdapter.send chunk stops at the `else:` of the timeout handling. It never shows `conn.urlopen(...)`, though it does show get | to triage | to triage |
| GD-025 | C-5 | 3/5: The answer correctly says the chunk (help.py `_implementation`) doesn't state supported Python versions, and it doesn't invent a range. It does say "the code uses `X \| None` union annotations and f-strings". Only f-strings appear in the chunk, and `X \| None` doesn't, so that claim can't be checked against the chunk. The 3.10.3 example is accurately described as only an example. The answer m | to triage | to triage |
| GD-025 | C-8 | 3/5: The summary is two sentences, which fits the target. Both are long and carry extra detail: the list of indirect hints, the CPython 3.10.3 example, and the Jython/IronPython remark. That detail pads what is really a plain "not answerable from these chunks" message. The steps array is empty, so there are no step 'what' sentences to judge. The answer is clear but one part runs long. | to triage | to triage |
| GD-026 | C-7 | 3/5: The core claim is backed. `is_redirect` checks for a `location` header and `status_code in REDIRECT_STATI`, and `get_redirect_target` uses it to return the URL or `None`. Two details are not in the cited lines. The claim that the adapter passes `redirect=False` to urllib3 is not visible, because the adapters.py chunk ends before the urlopen call. The claim that `allow_redirects` is passed fro | to triage | to triage |
| GD-026 | C-8 | 3/5: The summary is three sentences, which fits the limit, and steps are empty, so there are no step 'what' sentences to judge. The first two sentences are long and dense. They carry extra detail the question didn't ask for, such as "passed from `Session.request` into `Session.send` via `send_kwargs`" and "`redirect=False` to urllib3". The third sentence is a caveat about missing chunks. It is use | to triage | to triage |

## New Golden Cases Proposed

None from this run.
