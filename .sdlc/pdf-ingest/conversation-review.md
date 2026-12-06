# Conversation: review (pdf-ingest, promotion)

Append-only log. Format: templates/conversation-protocol.md.

---

## 2026-12-06T05:05:00Z · Subagent (review) · subagent_question

**OQ-R1 (findings 1 to 4).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

Fix the four Minor reliability findings now, or accept them? Finding 1: the start sweep deletes another store's live `commonplace-pdf-*` folders (the e2e store on 5181 can cut a conversion in the dev store on 5180). Finding 2: a half-finished `pdf:setup` leaves a Python that passes the pre-flight, so folder PDFs are recorded as failed and never retried. Finding 3: the 50-PDF queue cap counts only after the body arrives. Finding 4: `stop()` can start the next queued conversion before exiting.

Recommended: fix 1 and 2 (small, and they decide whether a folder PDF is lost); leave 3 and 4 for later.

---

## 2026-12-06T05:05:01Z · Subagent (review) · subagent_question

**OQ-R2 (missing real runs).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

The test plan marks two checks P0 that are not on record: the real-CLI run of GD-014 and GD-016 (the record holds 6 of 11 cases), and TC-036, `npm run pdf:setup` on a fresh clone. Run both once before merge?

Recommended: yes. Each is a one-off manual run, and the answers recorded so far (including GD-010) are good.

---

## 2026-12-06T05:05:02Z · Subagent (review) · subagent_question

**OQ-R3 (architecture map).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

The code adds `.venv/` and `.models/` (git-ignored, made by `pdf:setup`), and neither is in the map's Data stores table. Treat them as data stores, which would make the gap Major under the review skill's rule?

Recommended: no. They hold no user data. Add one row and name `scripts/pdf-setup.mjs`; I recorded it as Minor.

---

## 2026-12-06T05:05:03Z · Subagent (review) · decision

Verdict **Approve** (0 Critical, 0 Major, 8 Minor, 3 Nit). F-1 to F-6 are each in code and tested. Lint, typecheck and vitest (798 tests) pass; Playwright was not run, as instructed. Report: `.sdlc/pdf-ingest/review.md`.

## 2026-12-06 · User · answers

Fix: "Fix #1, #2 + map row (Rec.)". Extra checks (real Claude GD-014, GD-016; fresh-clone pdf:setup): "Both (Recommended)".

---

## 2026-12-06 · User · approval

Review approved and push to PR #37: "Approve and push (Rec.)". Pipeline complete; merging is the user's call.

---
