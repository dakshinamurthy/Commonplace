# PDF ingest

> Follows `templates/doc-standard.md` in BoB. A **promotion** of the kept spike (PR #37, base `cc91687`): it describes and checks what was built (`bob/resources/spike.md` §5).

## TL;DR

- **Problem**: Commonplace refused PDFs, and flat extraction detaches text from its headings and flattens tables, so search, Related and Claude lose context (issue #32).
- **For**: the single user, on their own Mac, adding reports and papers a few times a week.
- **MVP (built)**: Upload and Folder watch make one unread **PDF note** that says *Converting…*; local Docling splits it into **parts** with **heading paths**, tables kept as tables; scans say "This PDF has no text"; parts feed search and Related; **Ask Claude about this PDF** sends only matching parts, never the file.
- **Gaps for build**: no-match sends nothing (R-009a), stop words ignored (R-009b), reproducible `.venv` (R-010), missing tests (R-004, R-007, R-011).
- **Blocking open questions**: none. All answered 2026-12-05 (§12).

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | Claude (spec sandbox), from the user's decisions |
| **Date** | 2026-12-05 |
| **Status** | Approved by the user, 2026-12-05 |
| **Work Type** | New Feature (promotion of the kept spike, PR #37) |
| **Issue** | #32 |
| **Feature Flag(s)** | N/A (the hosted demo disables Upload, `UploadDialog.tsx:36,63`) |
| **AI-Driven** | Yes |
| **AI Surface** | RAG |
| **Security Callouts** | 6: 4 traditional, 2 AI/LLM (§11) |

---

## 1. Problem Statement

Issue #32 asks for PDFs "extracted and chunked **without losing its structure**". Before this feature Upload and Folder watch refused PDFs. The issue chose Docling (MIT, local, `HybridChunker`, `repeat_table_header`) over flat extractors.

### User journey (MVP)

```mermaid
flowchart LR
    A["Upload, or Sync folder"] --> B{"Starts with %PDF-?"}
    B -- no --> X["'This file is not a PDF.'"]
    B -- yes --> C["PDF note: Converting…"]
    C --> D{"Docling"}
    D -- parts --> E["Parts with heading path; tables"]
    D -- no text --> N["'This PDF has no text…'"]
    D -- error --> F["'Could not convert this PDF.'"]
    E --> G["Search and Related"]
    E --> H{"Ask: any part matches?"}
    H -- yes --> I["Answer + parts used"]
    H -- no --> J["'No part of this PDF matches your question'"]
```

*Caption: the MVP journey with its error paths; the no-match branch is a build gap (R-009a).*

## 2. Business Justification

### Verdict: Adequate (17/25)

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | The user's own issue; the spike shows "2 Methods › 2.1 Sites" and a table across two parts on `survey.pdf` | 3/5 |
| **Why now** | Spike kept, PR #37 open; promotion before merge | 3/5 |
| **Impact breadth** | One user, occasional PDFs | 2/5 |
| **Alternatives considered** | Issue #32: pdf.js/unpdf, PyMuPDF4LLM, Marker, Unstructured, hosted parsers | 5/5 |
| **Measurable outcome** | §6 targets, accepted 2026-12-05 | 4/5 |

Narrow audience by design (a personal tool); the user chose promotion.

### Challenges raised

| Claim | Challenge | Outcome |
|-------|-----------|---------|
| "Docling keeps structure" | PDFs have no heading levels | Full paths only for numbered headings; one level otherwise, accepted (OQ-8) |
| "No limit" is safe | Long text passes the 100,000-char edit cap | User keeps the cap: long PDF notes can't be edited (D-2) |
| "Nothing leaves the machine" | First run downloads models | Notice says so; SC-002 |
| "Only matching parts go" | With no match, 4 parts went | Now a requirement: send nothing (R-009a) |

**Alternative raised**: score parts with the app's stop-word list (`src/related/stopWords.ts`); accepted (R-009b).

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| The user | Owner of this Commonplace | Find and question a PDF by section and table; only asked-for parts leave the Mac | A few PDFs a week |

## 4. Requirements

**Built** = in PR #37 with a test; **Gap** = work for build.

### P0 - Must Have

| ID | Requirement | Acceptance Criteria | Status |
|----|-------------|---------------------|--------|
| R-001 | Upload takes a PDF; the first bytes (`%PDF-`) decide | Given `survey.pdf`, then a PDF note opens; given non-PDF bytes named `.pdf`, then "This file is not a PDF." and nothing is stored | Built |
| R-002 | Folder watch reads `.pdf` on Sync, each path once, even if it later fails (D-1) | Given two Syncs, then one note and "Nothing new" | Built |
| R-003 | One unread note per PDF, shown at once as *Converting…*, filled in when done; title from Docling or the file name, ≤ 200 chars | Given an upload, then the row shows "PDF · Converting…", later the parts | Built |
| R-004 | Parts ≤ 512 tokens, each with its heading path (parents rebuilt from numbered headings); lists and figure captions stay with their text | Given `survey.pdf`, then 6 parts, one "2 Methods › 2.1 Sites"; given a list and a captioned figure, then each sits in its section's part | Built; **Gap**: list/caption test (plan, OQ-9) |
| R-005 | Tables stay tables, header repeated in each part, cells shown as text | Given `survey.pdf`, then both "3 Results" parts show headers Species … Long Meadow; Lapwing reads 0, 3, 28 | Built |
| R-006 | Scans are not OCR'd; the note says so | Given `scanned.pdf`, then "This PDF has no text. It looks like a scan, and Commonplace does not read scanned PDFs." | Built |
| R-007 | Error, 1-hour timeout or store restart → "Could not convert this PDF." | Given Docling exits non-zero, then that message | Built; **Gap**: no test |
| R-008 | Note text is every part with its heading path, for search and Related | Given a search for "lapwing", then the note is listed | Built |
| R-009 | Ask card: question ≤ 1,000 chars; ≤ 4 matching parts to `claude -p`, no tools, never the file; answer ≤ 4,000 chars as text with the parts used, highlighted and linked | Given "Where was the water table high into May?", then the answer cites "4 Discussion"; given a converting note, then 409 and no call | Built (stand-in Claude) |
| R-009a | No part matches → nothing goes to Claude; the card says "No part of this PDF matches your question" | Given "xyzzy qwerty", then Claude is not called and that message shows | **Gap** (today `ask.ts:38` sends 4 parts) |
| R-009b | Matching ignores stop words | Given "How were the counts made?", then "were" adds no score | **Gap** |
| R-010 | Docling runs from the project `.venv` (`COMMONPLACE_PYTHON` overrides), pinned, set up by a repo step | Given a fresh clone and the setup step, then `.venv/bin/python -c "import docling"` works and nothing installs outside the repo | **Gap** (design input) |
| R-011 | No size limit: bytes stream to a temp file, removed after; one conversion at a time | Given two uploads, then the second waits; no `commonplace-pdf-*` folder is left | Built; **Gap**: no test |
| R-012 | Deleting a note removes its parts; deleted while converting stays deleted; Delete all empties PDF data | Given a converting note deleted, then none reappears | Built |
| R-013 | Privacy notice covers Ask and the model download | Given the notice, then it says so (E2E-008) | Built |

P1, P2: none.

## 5. Scope

**In scope**: R-001 to R-013 and the gaps above. **Out of scope**: the hosted demo; editing parts; other formats (DOCX, PPTX).

### Decisions recorded

| ID | Behaviour | What the user sees | Reason |
|----|-----------|--------------------|--------|
| D-1 | A folder PDF whose conversion fails or is interrupted is **not retried**: its path is recorded when the note starts (`pdfStore.ts:26`) | The note says "Could not convert this PDF."; later Syncs skip the file | The user's choice, 2026-12-05 |
| D-2 | PDF notes keep the 100,000-char text cap on edits (`noteFields.ts:6,28`) | Editing the title or tags of a longer PDF note shows "Text can be at most 100,000 characters." and nothing is saved | The user's choice, 2026-12-05 |

### Design inputs (user, 2026-12-05)

- Update `docs/architecture.md`: `pdf` modules, their dependencies, PDF boundary rows.
- New ADR for the Python/Docling dependency; amend ADR 0006 for tables.
- A pinned requirements file and a setup step (R-010).

### Deferred (not in MVP)

- OCR of scans; page-by-page progress (*Converting…* only, OQ-10).
- Try again for a failed conversion; keeping the original file.
- Semantic retrieval; full heading paths for unnumbered PDFs.

## 6. Success Metrics

Accepted 2026-12-05 (orchestrator, moderate mode).

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| PDFs with text that end `done` | ≥ 9 of 10 | 2 weeks after merge | `SELECT status, count(*) FROM pdf_document GROUP BY status` |
| Numbered-heading parts with a full path | 100% | Before review | `survey.pdf` e2e + one real PDF |
| Happy golden cases citing a sent part | 3 of 3 | Before review | `bob-eval` |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| # | Existing | Change | Intentional? | Migration |
|---|----------|--------|:------------:|-----------|
| 1 | Upload: images, 10 MB (`UploadDialog.tsx:62-65`) | Also PDFs, any size | Yes | N/A |
| 2 | Upload goes to You | A PDF opens its note (`UploadDialog.tsx:80`) | Yes | N/A |
| 3 | Folder watch: images, markdown | Also `.pdf` (`syncFolder.ts:34`) | Yes | N/A |
| 4 | Failed folder files are retried (`syncFolder.ts:9-10`) | Failed PDFs are not (D-1) | Yes, user's choice | N/A |
| 5 | Edits capped at 100,000 chars of text (`noteFields.ts:28`) | Long PDF notes can't be edited (D-2) | Yes, user's choice | N/A |
| 6 | User: only matching parts go to Claude | Code sends 4 parts on no match (`ask.ts:38`) | No → fixed by R-009a | Build |
| 7 | Architecture map lists all modules (`architecture.md:36,73,76`) | `pdf` modules missing | Yes → design input | Design |
| 8 | ADR 0006: no rich formatting without an ADR | Tables render as `<table>`, cells as text | Yes → amend ADR | Design |
| 9 | Store writes are JSON | `/api/store/pdfs` takes `application/pdf` (`server.ts:12,23`) | Yes | N/A |
| 10 | `note.source` has no `pdf` | Note table rebuilt once (`migrations.ts:7`) | Yes | Rows kept |
| 11 | Text row editable | Hidden on PDF notes (`NoteAttributes.tsx:28`) | Yes | N/A |
| 12 | Notice; store start | Notice adds Ask; start fails stuck conversions (`main.ts`) | Yes | N/A |

### 7b. Content Rules Impact

Only the edit cap (D-2). Titles keep 200 chars; the folder markdown 1 MB cap doesn't apply to PDFs.

### 7c. Authorization / Permission Impact

Single user, no roles; new routes sit behind the store's Host check (SC-006).

### 7d. Approval Workflow Impact

PDF notes skip the Inbox, like folder markdown.

### 7e. API Contract Impact

| Endpoint | Change | Compatible? | Consumers |
|----------|--------|:-----------:|-----------|
| `POST /api/store/pdfs` → `{ noteId? }` | New | Yes | Upload, Folder watch |
| `GET /notes/:id/pdf` | New | Yes | Note page |
| `POST /notes/:id/ask` → `{ answer, parts }`; 400, 409 | New | Yes | Ask card |
| Notes gain `pdfStatus`, `source: 'pdf'` | Modified | Yes | You list, note page |

### 7f. Shared / Synced Copies Impact

N/A.

### 7g. Feature Flag Interactions

No flags.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| Docling 2.156.0 and its stack in `.venv` | External (Python) | IBM Research | Med: unpinned today (R-010) |
| Models and tokenizer from Hugging Face, first run | External | Model owners | Med |
| Claude Code CLI | External | Anthropic | Low |

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Large PDF text in every list response and the search index | Med | Med | Design decides list payload (SC-003) |
| Malformed PDF hangs Docling | Low | Low | 1-hour timeout; one run at a time |
| Missing `.venv`: "Could not convert" with no hint | Med | Med | R-010 setup step |

## 10. AI-Driven Feature Profile

### Verdict: Yes

The Ask card sends retrieved parts to an LLM and shows its answer.

### AI Surface Profile

| Field | Value |
|-------|-------|
| **AI Surface Kind** | RAG (lexical matching → one answer) |
| **Provider** | anthropic, via the user's Claude Code CLI |
| **Model (planned)** | User's default; `TBD — design phase` |
| **Mode** | single-shot, structured JSON |
| **Token / cost class** | ~2.5K in / ≤ ~1K out |
| **Untrusted-content sources** | PDF text (uploads, folder files); the question |
| **Tool calling** | No (`--tools ""`, `--strict-mcp-config`) |
| **Destructive actions allowed** | No |
| **Data classification in prompts** | confidential |

### Prompt Artifact

`prompt.md` (mirrors `server/pdf/ask.ts`); golden set `golden-data.md`/`.json`, 11 cases with the user's reference outputs. Draft; refined in `design`, hardened in `security`.

## 11. Security Challenge & Callouts

> **Non-blocking.** The formal verdict belongs to `security`.

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data | No Concern | Stored locally like other notes |
| New attack surface | Callout | SC-001, SC-006 |
| AuthN / AuthZ | Callout | SC-006 |
| External dependencies | Callout | SC-002 |
| Compliance / regulated data | N/A | Personal tool |
| Operational / abuse | Callout | SC-003 |

### 11b. AI / LLM Categories

| Category | Status | Notes |
|----------|--------|-------|
| LLM01a — Direct injection | No Concern | Single user; GD-011 probe |
| LLM01b — Indirect injection | Callout | SC-004 |
| LLM02 — Output handling | No Concern | Schema, length cap, part filter, text only |
| LLM06 — Sensitive data | Callout | SC-005 |
| LLM08 — Excessive agency | No Concern | No tools |
| LLM07 — Tool design | No Concern | No tools |
| LLM04 — Cost | No Concern | ≤ 4 parts, one call per click |
| LLM05 — Supply chain | Callout | SC-002 |
| LLM09 — Overreliance | No Concern | Cites parts used |
| LLM10 — Prompt theft | N/A | Prompt in repo |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | Attack surface | Med | Native parser reads untrusted PDFs, incl. folder files | Bugs run with user's rights | No-shell `execFile`, timeout; patch Docling | Yes |
| SC-002 | Deps / LLM05 | Med | Unpinned stack; models from Hugging Face | Changed code runs locally | Pinned, hashed requirements and models | Yes |
| SC-003 | Operational | Low | No size limit | Disk, memory, slow lists | Streaming, timeout, list payload | Yes |
| SC-004 | LLM01b | Med | Instructions in a part | Skewed answer | Add delimiters; GD-010 | Yes |
| SC-005 | LLM06 | Med | Parts go to Anthropic | Unmatched parts went too | R-009a; GD-005 | Yes |
| SC-006 | AuthZ | Low | Non-JSON write route | Relies on CORS preflight | Test `text/plain`, multipart → 403 | Yes |

## 12. Open Questions

All closed 2026-12-05.

| OQ | Answer | By |
|----|--------|----|
| OQ-1 Retry failed folder PDFs? | Keep as is (D-1) | User |
| OQ-2 Edit cap on long PDF notes? | Keep the cap (D-2) | User |
| OQ-3 No match? | Send nothing (R-009a) | User |
| OQ-4 Architecture map | Yes, in design | User |
| OQ-5 ADRs | Yes, in design | User |
| OQ-6 Pinned setup | Yes, in design (R-010) | User |
| OQ-7 §6 targets | As proposed | Orchestrator (moderate mode) |
| OQ-8 One level for unnumbered headings | Accepted for MVP | Orchestrator (moderate mode) |
| OQ-9 List/caption fixture | In plan | Orchestrator (moderate mode) |
| OQ-10 Page progress | *Converting…* only | Orchestrator (moderate mode) |
| OQ-11 Stop words | Ignore them (R-009b) | Orchestrator (moderate mode) |

---

## Completeness Scorecard

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Built and shown |
| Business Justification | 7/10 | Adequate |
| Users & Personas | 8/10 | Single user |
| Requirements Clarity | 9/10 | Given/When/Then, status |
| Scope Definition | 9/10 | Decisions, Deferred |
| Success Criteria | 9/10 | Accepted |
| Impact Analysis | 9/10 | File refs |
| Dependencies | 8/10 | |
| Risks | 8/10 | |
| AI-Driven Profile | 10/10 | |
| Security Callouts | 9/10 | |
| **Overall** | **95/110** | |
