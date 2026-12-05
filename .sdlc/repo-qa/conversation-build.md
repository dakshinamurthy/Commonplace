# Conversation log — repo-qa · build

Append-only. Earlier phases of this run were not captured (gap noted in progress.yaml).

---

## 2026-12-05T00:00Z · Orchestrator · phase_start

Build started. User's DoD, verbatim:

> Be able to get CI green, start the server and verify with one relevant e2e test

---

---

## 2026-12-05T18:10Z · Subagent (build) · subagent_summary

T-001 is done. No questions were put to the user. The run was headless.

- **Produced:** the eval harness `npm run eval:repo-qa` in `tooling/evalRepoQa/`. It never runs in CI. It has 54 unit tests that run in CI. The spike baseline run is `2026-12-05T17-32Z-e0eecc` (13 cases, 15 questions), and `evals/eval-report.md` holds it.
- **Pinned commits:**
  - ky 3541888878c4d303a8bc2ad61815f4e048f55a5d
  - vite c126c33a8bf9d7b7ad0adce2a37d8b434c6a76c3
  - requests 76dfda3dbbe33933fa68700320ad889a3b97aa6a
- **Decisions:**
  - Questions go through RepoStore and the helper's own ask route. Only `git` (to pin the commit, or to build a fixture) and `claude` (to record what was sent and printed) are wrapped.
  - The adversarial cases use fixture repos made on disk.
  - The spike's prompt version is the hash of the system prompt in ask.ts.
  - An answer that holds key material is never written to the run file or sent to the judge.
  - A judge failure fails its criterion.
- **Baseline:**
  - dev: C-1 55%, C-2 100%, C-3 55%, C-4 45% (reported only), C-5 4.50, C-6 3.00, C-7 4.18, C-8 3.00.
  - holdout: C-1 100%, C-2 100%, C-3 100%, C-4 75% (reported only), C-5 4.33, C-6 3.50, C-7 4.25, C-8 4.00.
  - C-8 had 1 judge failure on each split.
- **Open items:**
  - Twice, the judge answered with the criterion name instead of its id. A fix to judge-prompt.md needs the user's approval.
  - The CLI has no temperature flag.
  - The user's blind calibration of the 13 cases is still to do.
