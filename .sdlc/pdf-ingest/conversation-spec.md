# Conversation: spec (pdf-ingest, promotion)

Append-only log. Format: templates/conversation-protocol.md.

---

## 2026-12-05T16:05:00Z · Subagent (spec) · subagent_question

Open questions for the user, relayed through the orchestrator (the sandbox cannot ask directly). Each has a recommended answer.

Blocking (before design):
1. OQ-1 Folder watch: retry a PDF whose conversion failed or was interrupted on the next Sync? Recommended: yes; remove its `folder_file` row on failure (today `server/pdf/pdfStore.ts:26` records it at start, against `src/folder/syncFolder.ts:9-10`).
2. OQ-2 Title/tag edits on PDF notes over 100,000 characters of text are refused (`src/notes/noteFields.ts:6,28`). Recommended: check only the fields being changed.
3. OQ-3 When no part matches the question, send nothing to Claude? Recommended: yes, show "No part of this PDF matches your question" (today the first 4 parts go, `server/pdf/ask.ts:38`).
4. OQ-4 Add the `pdf` modules, their dependencies and PDF boundary rows to `docs/architecture.md`? Recommended: yes, in design.

Non-blocking:
5. OQ-5 Amend ADR 0006 for tables and add an ADR for the Python/Docling dependency? Recommended: yes, in design.
6. OQ-6 Make the `.venv` reproducible with a pinned `requirements.txt` and a setup script? Recommended: yes.
7. OQ-7 Confirm the §6 success targets (≥ 9 of 10 PDFs done in 2 weeks; 100% heading paths on numbered PDFs; 3 of 3 happy golden cases cite a part).
8. OQ-8 Accept one-level heading paths for PDFs without numbered headings in the MVP? Recommended: yes, defer.
9. OQ-9 Add a fixture with a list and a captioned figure? Recommended: yes, in plan.
10. OQ-10 Confirm *Converting…* without page progress? Recommended: yes.
11. OQ-11 Ignore stop words when matching parts? Recommended: yes.

Golden set: reference outputs, in the user's words, for happy cases GD-001, GD-002, GD-003.

---

## 2026-12-05T16:05:01Z · Subagent (spec) · subagent_summary

Wrote drafts (promotion of the kept spike, PR #37; each marked "Draft — awaiting user approval"):
- `feature-spec.md` (301 lines): work type New Feature; 13 P0 requirements with Given/When/Then and built/gap status; business justification Adequate (16/25); 12 impact rows, 4 unintentional (OQ-1 to OQ-4); ai_driven true (RAG: Ask Claude about this PDF via `claude -p`, no tools); 6 security callouts (SC-001 to SC-006); scorecard 92/110.
- `prompt.md` (mirrors `server/pdf/ask.ts`), `golden-data.md` and `golden-data.json` (11 cases: 3 happy awaiting the user's reference outputs, 3 edge, 3 negative, 2 adversarial; no regression cases: no knowledge base).

Decisions taken from `progress.yaml` (binding): both ways in, one note per PDF, no OCR, no limits, converting placeholder, chunks for search/Related/Ask, project `.venv`.

Open for next phase: OQ-1 to OQ-4 block design; gaps for build: setup reproducibility (R-010), tests for lists/captions, the failed path and the queue. Spec runs ~3,370 words, a little over the doc standard's 3,000.

---

## 2026-12-05T16:20:00Z · User · user_answer

Answers to the spec sandbox's blocking open questions, relayed by the orchestrator:

> OQ-1 (failed folder PDF never retried): Keep as is
> OQ-2 (edit refused on PDF notes over 100,000 characters): Keep the cap
> OQ-3 (no part matches the question): Send nothing (Rec.)
> OQ-4/5/6 (architecture map, Python/Docling ADR, ADR 0006 amendment, pinned requirements + setup step): Yes, all in design (Rec.)

---

## 2026-12-05T16:21:00Z · Orchestrator · autonomy_decision

Moderate mode; non-blocking sandbox questions answered by taking the sandbox's recommendation (autonomy.md §1, "Questions a sandbox raised"), listed for the user at approval:
OQ-7 §6 targets as proposed; OQ-8 one heading level for unnumbered headings accepted for the MVP; OQ-9 lists/figure-caption fixture goes to plan; OQ-10 "Converting…" without page progress confirmed (also the prototype's recorded open question); OQ-11 ignore stop words when matching parts.

---

## 2026-12-05T16:30:00Z · User · user_answer

Reference outputs for the golden happy cases, verbatim:

> GD-001 Long Meadow, as the water table stayed high into May
> GD-002 Counts were made in the first 3 hours after dawn, once a fortnight. Source: Section 2.3. Sampling
> GD-003 There are 3 lapwing territories at Reed Lake. Source Table.

Orchestrator note: in e2e/fixtures/survey.pdf the Sampling section is numbered 2.2; kept verbatim, raised with the user at approval.

---

## 2026-12-05T16:53:00Z · Subagent (spec) · subagent_summary

Finished the drafts using the answers at 16:20:00Z, 16:21:00Z and 16:30:00Z:
- `feature-spec.md` (308 lines, 2,897 words): now has D-1, so a failed folder PDF isn't retried, and D-2, so PDF notes over 100,000 characters can't be edited. Both are documented and intentional ("the user's choice, 2026-12-05"). Added gaps R-009a (send nothing when no part matches) and R-009b (ignore stop words). OQ-4/5/6 are recorded as design inputs. All 11 open questions are closed, each with who answered it. Business case 17/25, scorecard 95/110.
- `prompt.md`: the retrieval steps now cover stop words and sending nothing on no match.
- `golden-data.md` and `.json`: GD-001 to GD-003 now hold the user's reference outputs verbatim, and GD-002 carries the section-number note. GD-005 and GD-011 now expect no call to Claude. Matched parts were recomputed with stop words ignored, and today's parts are kept beside them.

Gaps for build: R-009a, R-009b, R-010 (pinned `.venv` setup), tests for R-004 lists/captions (plan), R-007 failed path and R-011 queue/cleanup.

---

## 2026-12-05T16:45:00Z · User · user_answer

> GD-002: Change to 2.2
> Spec: Approve

---
