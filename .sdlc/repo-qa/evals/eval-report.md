# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Not yet. 1 criterion rows miss their threshold.
- Furthest from its threshold: C-5 on dev (4.17 against ≥ 4.0).
- Compared with: baseline 2026-12-05T17-32Z-e0eecc, previous run 2026-12-06T04-37Z-8bae27.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-06T04-42Z-0a15ad |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:0ff3bf270f10 |
| Generation model | claude-fable-5-2 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 0a04850 |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 55% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 55% | 100% | 100% | pass |
| C-4 | dev | reported | 45% | 100% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.00 | 4.17 | fail |
| C-6 | dev | ≥ 3.5 | 3.00 | 3.00 | 3.50 | pass |
| C-7 | dev | ≥ 4.0 | 4.18 | 4.09 | 4.64 | pass |
| C-8 | dev | ≥ 3.5 | 3.00 | 3.67 | 3.50 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.17, 3.50, 4.64, 3.50]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 3.79 |
| edge | 2 | 2/2 | 4.33 |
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

Re-judged: GD-020, GD-024.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|
| GD-001 | C-8 | 3/5: The summary is three sentences, but each one is very long and dense. It chains long lists with semicolons, such as the full header list and the override rules, so it is not plain or short. Several step 'what' fields are single sentences that run long. Step 9's covers many clauses, step 7's is long, and step 2 has a parenthetical aside. The answer is clear and not repetitive, but two parts run | to triage | to triage |
| GD-022 | C-6 | 3/5: The main path is create -> #run -> #retry -> timeout -> reject -> #throwProcessedError, and the order is right. Step 2's next, "this.#retry()", does appear in #run, so that link is real. #retry is never shown, and the answer admits this. Step 3's next, "reject(new TimeoutError(request))", is a real action but not a call that leads to step 4. The hop from that rejection to the catch in create  | to triage | to triage |
| GD-022 | C-8 | 2/5: The summary has four long, dense sentences, not two or three plain ones. It adds details such as the message format, the body-read timeout path and a note on missing code. Step 3's 'what' is a long sentence that joins several actions with semicolons. Step 4's 'what' also packs in several clauses. The answer is clear but padded and long in several places. | to triage | to triage |
| GD-024 | C-8 | 3/5: The summary runs to three sentences and the steps list is empty, so there are no step 'what' lines to judge. The first sentence answers the question directly. The second is long and packs in details the question doesn't need: the urlopen flags "redirect=False, assert_same_host=False, preload_content=False, decode_content=False" and the proxy URL rule. The third is a short caveat. The answer i | to triage | to triage |

## New Golden Cases Proposed

None from this run.
