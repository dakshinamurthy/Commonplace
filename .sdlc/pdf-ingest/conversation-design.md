# Conversation: design (pdf-ingest, promotion)

Append-only log. Format: templates/conversation-protocol.md.

---

## 2026-12-05T17:00:00Z · Orchestrator · grill

Round 1 (to the user):
1. List payload: a PDF's full text rides in every notes list and the search index (~1 MB per 400 pages). Rec: keep for MVP.
2. Pinning the Python side. Rec: exact versions + setup script; hashes and model revisions deferred.

> List size: Trim the list
> Pinning: Versions now (Rec.)

Follow-up, answered by the orchestrator (moderate mode; recommendation cites the code): readers of `listNotes` are the search index (`src/search/noteIndex.ts:52`, once per tab), Related (`src/ui/notes/useRelated.ts:65`, every note open), repeated-link check and graph (no text needed). So: `GET /notes` trims a PDF note's text to a 300-character preview; `GET /notes/pdf-text` gives full text once for the index; Related reads the index's notes instead of re-listing.

---

## 2026-12-05T17:05:00Z · Orchestrator · autonomy_decision

Grill questions answered with a recommendation citing code, ADR or spec (autonomy.md §1): module boundaries for `src/pdf` and `server/pdf` (docs/architecture.md "Allowed dependencies"; `src/pdf/pdfApi.ts` imported `notes/api` directly, against `src/notes/index.ts` line 1); x-file-name required on the PDF route (spec SC-006); parts wrapped in `<part>` tags (spec SC-004, GD-010); stop words owned by server/pdf (architecture map: store server uses nothing in `src/`); no-match contract (spec R-009a); ADR 0012 + 0006 amendment (spec design inputs OQ-4/5/6).

---

## 2026-12-05T17:08:00Z · User · user_answer

Shared understanding, decisions 1–8 as listed:

> Yes, write the design

---

## 2026-12-05T17:20:00Z · User · user_answer

> Design: Approve

---
