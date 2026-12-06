# Conversation: security (pdf-ingest, promotion)

Append-only log. Format: templates/conversation-protocol.md.

---

## 2026-12-05T17:21:12Z · Subagent (security-review) · subagent_question

**OQ-S1 (F-6, SC-006).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

Vite's default CORS (Vite 8.4.0, `server.cors` and `preview.cors`) approves preflight for any `localhost` / `127.0.0.1` origin on any port, and it runs before the `/api/store` proxy. So a page from another local origin can write to and read from the store, including `/pdfs`, `/ask` (paid Claude runs) and `/delete-all`. This pre-dates PDF ingest. Fix it in this feature (set `cors: false` for server and preview, and make the store refuse a foreign `Origin`)? Recommended: yes, in this feature's build; it is two config lines and one check, and the PDF routes raise the stakes.

---

## 2026-12-05T17:21:13Z · Subagent (security-review) · subagent_question

**OQ-S2 (F-12, D-1).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

A Sync before `npm run pdf:setup` makes every folder PDF fail and records its path, so D-1 means they are never retried after setup. Add a narrow check before a note is made: no `.venv` Python means 503 "PDF conversion is not set up. Run npm run pdf:setup.", nothing recorded? Conversion failures stay not retried. Recommended: yes.

---

## 2026-12-05T17:21:14Z · Subagent (security-review) · subagent_question

**OQ-S3 (F-4, F-5, SC-002).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

Hashes and model-revision pins stay deferred (the user's choice, ADR 0012). May the build still add three controls that need no new dependency: models downloaded once by `pdf:setup` into a repo-local git-ignored folder, the converter run offline (`HF_HUB_OFFLINE=1`) with a minimal environment, and `pip-audit` in the setup step? Recommended: yes; they shrink the exposure without pinning anything.

---

## 2026-12-05T17:21:15Z · Subagent (security-review) · subagent_question

**OQ-S4 (F-3).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

Lock down the Ask run like recipes do (`--safe-mode`, `--setting-sources ""`, `--permission-mode dontAsk`, instructions through `--system-prompt`, a fresh empty working folder), and apply it in `server/store/claude.ts` so the existing title-and-tags suggestion gets it too? Recommended: yes, one place, both callers.

---

## 2026-12-05T17:21:16Z · Subagent (security-review) · subagent_question

**OQ-S5 (prompt.md open items).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

Pin a model for Ask, or keep the user's Claude Code default? Add a token or spend cap? Recommended: keep the default (the CLI's own choice, revisited in bob-eval); no spend cap beyond one run per click, one run at a time per note, and a character cap per part sent.

---

## 2026-12-05T17:21:17Z · Subagent (security-review) · subagent_question

**OQ-S6 (F-5, LLM06 data posture).** I cannot reach the user from this sandbox, so this is recorded as an open question in `security-review.md` with my recommended answer.

PDF parts that match go to Anthropic under the user's own Claude Code account. Accept that as is, with the privacy notice (`src/ui/App.tsx:29`) and a new line on the answer card saying how many parts were sent? Recommended: accept; add the line.

---

## 2026-12-05T17:23:10Z · Subagent (security-review) · subagent_summary

Wrote `security-review.md` (     209 lines). Verdict: Approve (0 Critical, 0 High, 6 Medium, 5 Low, 1 Info); definition of done waived by the user.

Key decisions:
- Medium findings F-1 to F-6 are binding build constraints: no-match sends nothing (SC-005), XML-escape the part wrapper (SC-004), lock down the Ask run like recipes do, run Docling with a minimal environment and offline (SC-001, SC-002), and close the front-door CORS hole in Vite (SC-006).
- SC-001, SC-003, SC-004, SC-005, SC-006 resolved; SC-002 carried forward (hashes and model pins deferred by the user, ADR 0012).
- Where `prompt.md` and the approved design differ (wrapper tags, stop-word module) the design wins; the edits are listed under Prompt edits.

Open items for the next phase: six open questions (OQ-S1 to OQ-S6) with recommendations; 11 proposed adversarial golden cases (GD-012 to GD-022, Appendix A) for the orchestrator to apply to `golden-data.md` and `.json` in lockstep (not applied here); 17 TC-SEC cases for the test plan; F-6 was read from Vite 8.4.0 source, not run; the real `claude` CLI was not run (still untried per `progress.yaml`).

---
## 2026-12-05T17:40:00Z · User · answers

- OQ-S1 (F-6 front-door CORS): "Fix in this feature (Rec.)"
- OQ-S4 (lock-down scope): "Yes, both callers (Rec.)"
- OQ-S3 (interim supply-chain controls): "Yes, all three (Rec.)"
- OQ-S2, OQ-S5, OQ-S6 (the rest): "Take them all (Rec.)"

---

## 2026-12-05T17:55:00Z · Orchestrator · upstream_edit_proposed

Applied GD-012 to GD-022 to `golden-data.md` and `.json` (`refined_in_phase: security_review`). Drafted design rows D-16 to D-21 in `technical-design.md` and a hardening section in `prompt.md`, both marked awaiting approval. Upstream edits are the user's call.

---
## 2026-12-05T18:00:00Z · User · approval

Upstream edits and security review: "Approve (Recommended)". Security completed; plan is next.

---

## 2026-12-06 · User · upstream_edit

D-19 gains the Vite proxy `changeOrigin: false` note found in T-004: "Add the note".

---
