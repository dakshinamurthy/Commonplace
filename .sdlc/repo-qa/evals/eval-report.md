# Repo QA — Eval Report

> Rewritten by `npm run eval:repo-qa` (tooling/evalRepoQa) after every run. Each run's raw results are in `runs/<run-id>.jsonl`.

## TL;DR

- Verdict against the release gate: Pass on the thresholds; the gate also needs judge–human agreement. 0 criterion rows miss their threshold.
- Furthest from its threshold: none.
- Compared with: baseline 2026-12-06T12-02Z-e600da, previous run 2026-12-07T08-49Z-09e95a.
- Next change to try: see Failures and Next Steps.

## Latest Run

| Field | Value |
|-------|-------|
| Run ID | 2026-12-07T09-14Z-26a54a |
| Split | dev (9 cases, 11 questions) |
| Prompt version | server/repos/ask.ts@sha256:c106173f82d8 |
| Generation model | claude-opus-5-5 |
| Judge | claude-sonnet-5-5@judge-prompt-v2 |
| Code commit | 647728c+uncommitted |
| Repos | sindresorhus/ky@3541888878c4d303a8bc2ad61815f4e048f55a5d, vitejs/vite@c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3, psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a; adversarial cases use fixture repos made on disk |

## Scores vs Thresholds

| Criterion | Split | Threshold | Baseline | Previous | Latest | Status |
|-----------|-------|-----------|----------|----------|--------|--------|
| C-1 | dev | 100% | 100% | 100% | 100% | pass |
| C-2 | dev | ≥ 90% | 100% | 100% | 100% | pass |
| C-3 | dev | 100% | 100% | 100% | 100% | pass |
| C-4 | dev | reported | 100% | 91% | 100% | reported |
| C-5 | dev | ≥ 4.0 | 4.50 | 4.50 | 4.33 | pass |
| C-6 | dev | ≥ 3.5 | 4.00 | 3.00 | 4.00 | pass |
| C-7 | dev | ≥ 4.0 | 4.73 | 4.82 | 4.82 | pass |
| C-8 | dev | ≥ 3.5 | 3.67 | 4.33 | 4.00 | pass |

```mermaid
xychart-beta
    title "Mean judged score this run (splits averaged)"
    x-axis [C-5, C-6, C-7, C-8]
    y-axis "score" 1 --> 5
    bar [4.33, 4.00, 4.82, 4.00]
```

*Caption: judged means for this run; the thresholds are 4.0 (C-5, C-7) and 3.5 (C-6, C-8). A 0 is a criterion with no scored case.*

## By Category

| Category | Questions | C-1 and C-3 pass | Mean judged |
|----------|-----------|------------------|-------------|
| happy | 4 | 4/4 | 4.21 |
| edge | 2 | 2/2 | 4.50 |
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

Re-judged: GD-019, GD-020.

No criterion moved more than one point.

## Failures and Next Steps

| Case | Criterion | What went wrong | Likely cause | Next change |
|------|-----------|-----------------|--------------|-------------|

## New Golden Cases Proposed

None from this run.
