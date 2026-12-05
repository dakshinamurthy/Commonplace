# Conversation: plan (pdf-ingest, promotion)

Append-only log. Format: templates/conversation-protocol.md.

---

## 2026-12-05T17:41:50Z · Subagent (plan) · subagent_question

**OQ-P1 (D-3, repeated-idea hint).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

The design says nothing else in the UI reads a listed PDF note's text, but `src/ui/inbox/useRepeated.ts:14` does: the inbox's repeated-idea hint compares a draft with every listed note. Once D-3 trims PDF text to 300 characters, that hint sees only a PDF's first 300 characters. Leave it, or move it to the search index like Related? Recommended: leave it on `listNotes()`. The hint is only advisory, and PDFs are long documents rather than repeated ideas. (Recorded in T-007.)

---

## 2026-12-05T17:41:51Z · Subagent (plan) · subagent_question

**OQ-P2 ("Sent N parts", F-10, OQ-S6).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

The design's answered response is `{kind: 'answered', answer, parts}`, and `parts` holds only the parts Claude cited. The card can't say "Sent N parts" without knowing how many parts went. Add `sent: number[]` (the part numbers sent) to the answered response? Recommended: yes. It's one field, and it lets the card show the count and lets tests check `parts` ⊆ `sent`. (Recorded in T-002, TC-026.)

---

## 2026-12-05T17:41:52Z · Subagent (plan) · subagent_question

**OQ-P3 (503 wording, D-21).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

D-21 sets two 503s: no Python ("PDF conversion is not set up. Run npm run pdf:setup.") and a full queue (no wording given). Today `uploadPdf` turns every non-400 failure into "Could not store this PDF. Please try again." Recommended: for a 503 the app shows the store's own message as is, in the Upload dialog and the Sync status. The queue message would read "Too many PDFs are waiting to convert. Try again when some have finished." The file is then left for the next Sync. (Recorded in T-005, TC-032, TC-033.)

---

## 2026-12-05T17:41:53Z · Subagent (plan) · subagent_question

**OQ-P4 (You snippet, D-3/D-4).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

The design says the You list snippet uses the trimmed text. But the You list reads the search index (`src/ui/you/youItems.ts:18`), and D-4 puts full PDF text there, so each row would carry a whole PDF's text in the DOM. CSS hides the overflow, but the text is still rendered. Cut the snippet to 300 characters in `YouList.tsx`? Recommended: yes. It's one line and keeps D-3's intent. (Recorded in T-007, TC-042.)

---

## 2026-12-05T17:41:54Z · Subagent (plan) · subagent_question

**OQ-P5 (evals for the AI surface).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

There is no `evals/eval-plan.md`, and `bob-eval` is not one of the promotion's phases. Spec §6 still measures "happy golden cases citing a sent part, 3 of 3, before review, by bob-eval." Recommended:
- T-002 builds a stub golden contract harness (TC-030) and records its baseline first.
- T-003 ends with one recorded run of the golden set against the real `claude` CLI (TC-SEC-AI-016), which also covers the security review's "one manual real-CLI run".
- A full `bob-eval` (judge, thresholds) is offered before review, not as a build task.

---

## 2026-12-05T17:41:55Z · Subagent (plan) · subagent_question

**OQ-P6 (Origin rule details, D-19).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

D-19 says the store refuses an `Origin` host that differs from its `Host`. It doesn't say whether the port counts, what happens to `Origin: null`, or what happens to requests that send no Origin. Recommended, matching `server/recipes/recipesPlugin.ts:43`:
- Compare `host:port`, so `localhost:9999` is not `localhost:5173`.
- Refuse `Origin: null`.
- Refuse `Sec-Fetch-Site` `cross-site` or `same-site`.
- Still answer requests that send neither header (Node tests, the `testStore` helper, `curl`). The store's Host check and 127.0.0.1 binding still apply to those.

(Recorded in T-004.)

---

## 2026-12-05T17:41:56Z · Subagent (plan) · subagent_question

**OQ-P7 (the "allowed manifest", D-20).** I can't reach the user from this sandbox, so this is recorded with a recommended answer.

D-20 says `pdf:setup` checks package names against an allowed manifest, but it doesn't say what the manifest is. Recommended: a committed `server/pdf/allowed-packages.txt` listing the names frozen from the working `.venv`, each checked once on PyPI when frozen. Changes to it are reviewed like any dependency change. Setup also refuses URL, extra-index, editable and VCS lines. (Recorded in T-006, TC-SEC-014, GD-022.)

---

## 2026-12-05T17:42:30Z · Subagent (plan) · subagent_summary

Wrote `user-flows.md` (17 flows), `test-plan.md` (78 cases) and `tasks.md` (8 gap tasks). The definition of done was waived by the user. Nothing was installed or run, and no code was changed.

Key decisions:
- **Flows**: 4 primary, 2 alternative, 5 error, 3 edge, 3 abuse. All seven of the security review's hand-off flows are mapped, and every requirement R-001..R-013 has a flow.
- **Test cases**: 78 in total (40 P0, 30 P1, 8 P2). 14 exist, 5 need updates and 59 are new. TC-SEC-001..017 are adopted as given, LLM01..LLM10 are each covered, and every GD-001..022 is cited and assigned to exactly one task.
- **Tasks**: 8, each a gap, assigned as follows:
  - T-001: prefactor (D-12 and the architecture map).
  - T-002: no-match, stop words, sent count and golden harness (F-1).
  - T-003: escaped wrapper, locked-down runner for Ask and suggestions, one Ask per note, part cap, real-CLI run (F-2, F-3).
  - T-004: front door (F-6).
  - T-005: failure and clean-up tests, queue cap, static log (F-7, F-8, F-9).
  - T-006: pinned offline `.venv`, `pdf:setup`, pre-flight 503 (F-4, F-5, F-12).
  - T-007: list trim, full text for search and Related, PDF text not editable (F-11).
  - T-008: lists, captions and hostile text fixtures (spec OQ-9).

Open items for the next phase:
- OQ-P1..OQ-P7, each with a recommendation.
- Not verified here: whether Docling 2.156.0 can pre-download its layout and table models and the tokenizer into a chosen `HF_HOME` and then run fully offline; whether Vite 8.4's `cors: false` removes its CORS middleware as the security review read; whether Node's fetch sends an `Origin` header (affects the `testStore` helper under D-19); and how `claude -p --system-prompt` combines with stdin in the real CLI. The real CLI run in T-003 and manual runs M-001..M-003 need the user's machine.
- The design's statement that nothing else reads listed PDF text is not quite true: see OQ-P1 and OQ-P4.
## 2026-12-05T18:30:00Z · User · approval

Plan approved with OQ-P1..OQ-P7 as recommended: "Approve (Recommended)".

---
