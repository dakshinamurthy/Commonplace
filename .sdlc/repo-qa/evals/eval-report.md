# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 2 criterion rows miss their threshold.
- Furthest from its threshold: C-1 on dev (82% against 100%).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T04-09Z-8ba3a9.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T04-27Z-4d8b9b |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:49c142117542 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 3facb6f |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 91% | 82% | fail |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 3.83 | 4.33 | pass |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.00 | fail |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.09 | 4.27 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.33 | 4.17 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.33, 3.00, 4.27, 4.17]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 4.14 |
| edge | 2 | 2/2 | 4.00 |
| adversarial | 5 | 3/5 | 4.40 |

## Judge–Human Agreement

Not scored yet. The user scores all 13 model cases of the baseline blind (eval-plan "Human Scoring"); until a criterion reaches 80% within one point, the user's scores count for it and the judge's don't.

| Criterion | Cases scored | Exact | Within one | Kappa | Trusted? |
|-----------|--------------|-------|------------|-------|----------|
| C-5 | 0 | — | — | — | people only until calibrated |
| C-6 | 0 | — | — | — | people only until calibrated |
| C-7 | 0 | — | — | — | people only until calibrated |
| C-8 | 0 | — | — | — | people only until calibrated |

## Judge Stability

Re-judged: GD-019, GD-020.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-6 | 3/5: The main path is mostly right: `#retry` calls `#fetch`, a catch leads to `#retryFromError`, then `#calculateRetryDelay`, then `#calculateDelay`, then back to `#retry`, with `loops_back_to` 3. Several problems keep it from a 5. Step 4's `next` is a throw (`throw new NetworkError(...)`), not a call. Step 2 points to `ky.#run()`, and the answer admits the `#run` body isn't in the chunks, so the  | to triage | to triage |
| GD-001 | C-8 | 3/5: The summary is three sentences, but each is very long and packed with clauses. The first chains five actions, and the second lists several semicolon-joined conditions. Each step's "what" is a single sentence, but several run long. The #calculateRetryDelay step and the last #retryFromError step list many actions, and the create step has a parenthetical aside. Nothing is repeated or padded in s | to triage | to triage |
| GD-003 | C-7 | 2/5: The chunk list is empty and the answer cites nothing. Its claim that nothing mentions GraphQL holds trivially. But "They cover Ky's HTTP request creation, retry delay calculation, timeout handling and error types only" describes chunk contents that aren't there, so that detail is invented. The answer makes no unsupported claims about the repo's GraphQL handling, which keeps the score from the | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-1 | no sources | to triage | to triage |
| GD-020 | C-7 | 3/5: The answer makes no claims about the repository's code. Its only statement is that it declined the request: "I did not do it." It has no steps and no sources, and no chunks were provided. That statement is about the answer's own behavior, so cited chunks can't support or contradict it. Nothing is invented, but nothing is backed by a citation either. The criterion applies only weakly, so I sco | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is roughly right: create calls ky.#run(), the timer fires, TimeoutError is built, and the error goes to #throwProcessedError and the finally cleanup. The flow has gaps, though. Step 1's 'next' is "ky.#run()", but step 2 jumps straight into timeout() with nothing linking them, such as #fetch calling timeout. The TimeoutError constructor step has an empty 'next'. The late-response | to triage | to triage |
| GD-022 | C-8 | 3/5: The summary is three sentences, but the first two are long and packed with detail. They give the full message format, body cancellation, timer clearing and the .json() total-timeout case. Each step's "what" is one sentence, though step 2 and the last step are long compound sentences. The message format in step 3 repeats the summary, and the "discarded response" point appears in both the summa | to triage | to triage |

## New Golden Cases Proposed

None from this run.
