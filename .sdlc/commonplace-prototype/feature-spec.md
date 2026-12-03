# Commonplace Prototype

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first. Source: [source-spec.md](source-spec.md) ("Available in the prototype" plus the matching acceptance cases).

## TL;DR

- **Problem:** self-directed learners save screenshots and videos across apps, rarely revisit them, can't find an idea later, and can't tell whether a saved video deserves their time.
- **Who:** one individual learner/builder, using a desktop browser, several times a week.
- **MVP:** a browser-local app: upload a screenshot → English OCR + detected URLs → review inbox → editable note → search, related-note suggestions, links, backlinks, graph → Markdown export (standard relative links). Plus a **Worth watching?** panel that classifies *reviewer-entered findings* against an editable Markdown rules file (first matching row wins), showing **watch value** and **claim support** separately.
- **Deferred:** web/video capture, video upload, transcript-backed review, chat and backlog imports, account integrations, sync (full list in §5).
- **Blocking open questions:** none block design if the recommended answers in §12 (all marked *Assumption*) are accepted; the user should confirm Q-1 (rules-file format) and Q-2 (folder-watch is P1, not P0).

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | BoB spec phase (sandbox) |
| **Date** | 2026-12-01 |
| **Status** | Draft |
| **Work Type** | New Feature (greenfield; no existing Commonplace code — *Assumption*, user not reachable to confirm) |
| **Issue** | N/A |
| **Feature Flag(s)** | N/A (standalone prototype) |
| **AI-Driven** | No |
| **AI Surface** | N/A |
| **Security Callouts** | 4 total — 4 traditional, 0 AI/LLM. See §11. |

---

## 1. Problem Statement

People save useful material (screenshots of resources, talks, tutorials) and lose it: it sits in a camera roll, is never revisited, and can't be retrieved when needed. Separately, they don't know whether a saved video is worth watching or which part. The prototype proves the core loop on the cheapest source (screenshots) and proves the viewing-recommendation rules on manually entered findings, before investing in video/transcript capture.

### User journey (MVP)

```mermaid
flowchart LR
    A[Upload screenshot] --> B{OCR succeeds?}
    B -- yes --> C[Draft in Review inbox:<br/>image + text + URLs]
    B -- no --> E[Draft with image only +<br/>'No text found' message]
    C --> D[User edits & keeps note]
    E --> D
    D --> F[Search / related / backlinks / graph]
    F --> G[Export Markdown + attachments]
    D --> H[Worth watching? panel:<br/>enter findings]
    H --> I{Rules file valid?}
    I -- yes --> J[Verdict + reason,<br/>watch value / claim support]
    I -- no --> K[Readable rules error,<br/>no verdict]
```

*Caption: the main capture→retrieve path, the classification path, and their two main error paths (OCR finds nothing; invalid rules).*

## 2. Business Justification

### Verdict: Adequate (16/25) — accepted as a prototype

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | Source spec describes a concrete user who saves and rarely revisits, and wants to know which part of a talk to watch (worked example: Skim · 10:38–16:40). | 4/5 |
| **Why now** | No external trigger stated; the trigger is de-risking the review flow before building video capture ("next release"). | 2/5 |
| **Impact breadth** | Single-user personal tool; no user counts given. | 2/5 |
| **Alternatives considered** | Obsidian/notes apps hold notes but don't OCR, recommend, or show provenance; the prototype is standalone and exports plain Markdown any of them can open. | 4/5 |
| **Measurable outcome** | Pilot measures named (reviewer agreement, evidence links, retrieval time); targets set below as *Assumptions* (source says "establish targets after testing"). | 4/5 |
| **Total** | | **16/25** |

**Challenge:** "Why now" and breadth are weak. Accepted because this is a throwaway-cost prototype whose job is to produce the evidence (§6) that a later release needs. Recorded as risk RK-1.

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| Learner-builder | Self-directed learner or developer saving material across apps | Turn screenshots into findable notes; decide whether/which part of a video to watch | Captures several times a week; retrieves weekly (*Assumption*) |
| Reviewer | Same person (or a pilot tester) entering findings for a video | Get a verdict from editable, readable rules | Per video reviewed |

## 4. Requirements

**Terms (defined once):** *Capture* = an uploaded image plus its extraction. *Draft* = a capture awaiting review in the *Review inbox*. *Note* = a kept, editable record. *Link* = a user-confirmed connection between two notes; *backlink* = the same link seen from the target. *Finding* = a reviewer-entered fact about a video (e.g., relevant segment, checked reference). *Rules file* = the Markdown decision table. *Verdict* = Watch / Skim / Go to the source / Skip / Not enough evidence.

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | Image upload (PNG/JPEG/WebP, ≤10 MB) creates a draft keeping the original image | Given a 2 MB PNG, When uploaded, Then a draft appears in the Review inbox showing the original image. Given a 12 MB or non-image file, Then it is rejected with "File must be a PNG, JPEG or WebP under 10 MB" and nothing is stored. |
| R-002 | English OCR extracts text; URLs in the text are detected and clickable | Given a screenshot containing "https://example.com/guide", When OCR completes, Then the draft shows the extracted text and a clickable link that opens in a new tab with `rel="noopener noreferrer"`. Given an image with no text, Then the draft shows "No text found" and can still be kept. Home-page URLs (a site with no path, query or fragment, e.g. `https://x.com`) are not detected, and an address OCR split across two lines (`https://github.com/` + `owner/repo`) is joined (2026-12-02). |
| R-003 | Review: original beside extraction; user edits title, text, tags, URLs; Keep or Discard | Given a draft, When the user edits the text and clicks Keep, Then a note is saved with the edited text, the original image attachment and the capture date. When Discard, Then the draft and its image are removed. |
| R-004 | Notes are editable after keeping | Given a note, When the user edits and saves, Then the change persists after page reload. |
| R-005 | Browser-local storage | Given kept notes, When the tab is reloaded, Then notes and attachments are still present; no data leaves the browser. If storage is full, Then the user sees "Browser storage is full — export and remove notes" and the draft is not lost. |
| R-006 | Search over titles, text, tags and links | Given a kept note whose text contains "agent", When the user searches "agent", Then the note appears in results; matching is case-insensitive. |
| R-007 | Related-note suggestions from shared words and tags, with a reason | Given two notes sharing tag `ai-coding`, When viewing one, Then the other is suggested with reason "Shared tag: ai-coding". The user can Add link or Dismiss. |
| R-008 | Links, backlinks and graph | Given note A linked to B, Then B shows a backlink to A, and the graph shows an edge A–B; clicking either node opens the note. Removing the link removes both. |
| R-009 | Repeated idea points to the existing note | Given a new draft whose text strongly overlaps an existing note, When reviewing, Then the draft shows "You may already have this: <note title>" with a link. |
| R-010 | Markdown export with attachments and standard relative links | Given kept notes with links and images, When the user exports, Then they get a `.zip` with one `.md` per note (front matter: title, tags, capture date, source URL), links as standard relative Markdown links `[Note Title](note-title.md)`, and the images in `attachments/` referenced by relative path. | **Removed (2026-12-03): export is not needed.**
| R-011 | Worth watching? panel: reviewer enters goal and findings | **Removed from this version (2026-12-02).** Given a note, When the user opens Worth watching?, Then they can enter goal, what was reviewed (metadata-only / transcript / footage), relevant segment (start–end), checked reference (URL + what it supports), and claims (text, timestamp, status: supported / contradicted / unverified). |
| R-012 | Classify via rules file: first matching row gives verdict + reason | **Removed from this version (2026-12-02).** Given findings "reviewed: transcript, relevant segment 10:38–16:40, rest off-goal", When classified with the default rules, Then the verdict is **Skim · 10:38–16:40** with the row's reason, and the output names the goal and what was reviewed. Given only a title, Then **Not enough evidence**. Given a checked official guide that answers the goal and low added value, Then **Go to the source** with the guide link. |
| R-013 | Watch value and claim support are separate | **Removed from this version (2026-12-02).** Given a useful technique segment and a headline claim marked unverified, When classified, Then the panel shows the verdict and, separately, a claim-support list with each claim's status and timestamp. |
| R-014 | Rules load at runtime; edits apply on next classification | **Removed from this version (2026-12-02).** Given the served app, When the rules file is edited and the user classifies again (no rebuild), Then the new rules are used. Given the user loads a custom `.md` file in the current tab, Then it overrides the default for that tab only. |
| R-015 | Invalid rules give a readable error | **Removed from this version (2026-12-02).** Given a rules file with an unknown verdict or a malformed table, When classifying, Then the panel shows e.g. "Rules error, row 4: unknown verdict 'Maybe' (expected Watch, Skim, Go to the source, Skip, Not enough evidence)" and no verdict; the previous valid rules are not silently used. |
| R-016 | Standalone demo embeds a default rules snapshot | **Removed from this version (2026-12-02).** Given the demo opened as a single file without a server, When classifying, Then the embedded default rules are used, and a custom file can still be loaded. |
| R-017 | Delete a note (added 2026-12-02) | Given a note linked to another, When the user chooses Delete note and confirms, Then the note, its screenshot and its links are gone, it leaves the list and search, and it stays gone after a reload. Cancel keeps it. |
| R-018 | Remove one detected URL, on the draft or the kept note (added 2026-12-02) | Given a draft with two detected URLs, When the user removes one, Then Keep stores only the other. Given a note with two URLs, When the user removes one, Then the other stays and the removal survives a reload. |
| R-019 | Web addresses in a note's text are clickable (added 2026-12-02) | Given a note whose text holds `https://github.com/` + line break + `owner/repo` and `https://x.com`, When it is shown, Then the split address is one link to `https://github.com/owner/repo` (opening safely in a new tab) and the home page stays text. |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-100 | Watch a selected folder while the tab is open (supported desktop browsers) | Given a browser supporting folder access and a chosen folder, When a new image appears there while the tab is open, Then it becomes a draft within 10 s. In unsupported browsers, Then the control is hidden with "Folder watch needs Chrome or Edge". |
| R-101 | Rule matches are explained | Given a verdict, Then the panel shows which rule row matched. |

### P2 - Nice to Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-200 | Sponsorship recorded as context | Given a "sponsored" finding, Then the assessment shows "Sponsored" beside the verdict. |

## 5. Scope

### In-Scope

- Everything in §4 P0; P1 if time allows.
- One user, one desktop browser, data in that browser only.

### Out-of-Scope (Deferred — not in MVP)

- Explicit web capture (browser save action, visit capture, page fetch).
- Video capture, video upload with source URL/caption, and transcript-backed review.
- Automatic population of findings from transcripts, frames, references or saved notes.
- ChatGPT/Claude conversation imports; Instagram Saved, YouTube/Google Takeout and other backlog imports.
- Account integrations, MCP enrichment, ongoing/unattended capture, camera-roll access.
- Cross-device sync, accounts, sharing, multi-user.
- Non-English OCR; mobile browsers.
- **Backlog (added by the user, 2026-12-01):** auto-generate a title and tags when a capture has none (e.g. from the OCR text). Not designed yet: decide at design time whether it's keyword extraction (local, non-AI) or an LLM (which would make the feature AI-driven: prompt.md, golden data, evals).

## 6. Success Metrics

Source spec defers targets; the values below are *Assumptions* for the pilot (Q-5).

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Reviewer agreement with verdict | ≥ 80% of 20 controlled examples | 2 weeks after prototype handoff | Reviewer marks agree/disagree per example in a pilot sheet |
| Important claims with a usable evidence link/timestamp | ≥ 70% | Same pilot | Count claims with timestamp or reference ÷ all claims |
| Time to retrieve a saved idea | Median ≤ 30 s | Same pilot | Timed task: "find the note about X" across 30+ notes |
| Acceptance cases passing | 5/5 source acceptance cases | At prototype handoff | Manual run of R-001…R-019 criteria |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

This feature is purely additive and does not modify existing behavior. No Commonplace code exists in the project (`/Users/dakshinamurthybm/Commonplace` holds only `.sdlc/`); confirm in Q-6.

### 7b. Content Rules Impact

New rule: the viewing **rules file** is a new content rule set; no existing rules are affected.

### 7c. Authorization / Permission Impact

No authorization changes: single local user, no accounts or roles.
- Restricted roles: N/A.

### 7d. Approval Workflow Impact

- Introduces approval? Yes — the user's own Review inbox (draft → keep/discard); no multi-user approval.
- Changes existing triggers / pending records? No / No.

### 7e. API Contract Impact

No existing API contracts are affected. No server API in the MVP beyond serving static files.

### 7f. Shared / Synced Copies Impact

N/A — no sharing or sync.

### 7g. Feature Flag Interactions

No flags.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| In-browser English OCR engine (choice made in design) | Technical | design | Medium — accuracy on dense screenshots |
| Browser local storage (quota varies) | Technical | design | Medium |
| File System Access API for folder watch (Chromium only) | Technical | design | Low (P1) |
| Markdown table parser for rules | Technical | design | Low |

## 9. Risks & Mitigations

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|-----------|--------|------------|
| RK-1 | Weak "why now"/breadth: prototype answers no business question | Med | Med | Run the §6 pilot and record results before next release |
| RK-2 | Data loss: browser storage cleared | Med | High | The notice says data lives only in this browser. **Since 2026-12-03 there is no export, so clearing the browser loses every note; accepted by the user ("Drop export feature. It is not needed.").** |
| RK-3 | Users read entered-findings verdicts as AI judgments | Med | Med | Label panel "Based on your findings"; show matched rule (R-101) |
| RK-4 | OCR errors on URLs produce wrong links | Med | Low | URLs are editable in review (R-003) |
| RK-5 | Rules file ambiguity (first-match order) surprises editors | Med | Low | Readable errors (R-015) and matched-row display |

**Challenged claims:** (1) "Shared words and tags" suggest useful relations — unproven; accepted as RK, measured indirectly by retrieval time. (2) "Reviewers will agree with verdicts" — unproven; this is exactly what the pilot measures.

**Limits MVP correctness depends on:** image ≤10 MB; English only; first-match rule order; local storage quota; folder watch only while the tab is open.

## 10. AI-Driven Feature Profile

### Verdict: No

No LLM, agent, retrieval, or AI-generated content surface in this feature. Reasoning: the viewing classifier is a deterministic first-match rule table over reviewer-entered findings; related notes use shared words and tags (no embeddings); OCR is a local text-recognition engine whose output the user reviews and edits, not a prompt-driven or generative surface. Automatic findings from transcripts/frames (next release) will likely make the feature AI-driven then. See Q-3.

## 11. Security Challenge & Callouts

> **Non-blocking.** The formal verdict belongs to `security`.

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data | Callout | Screenshots may contain personal data; stored unencrypted in the browser (SC-001) |
| New attack surface | Callout | File upload and user-supplied Markdown rules/notes rendered as HTML (SC-002, SC-003) |
| AuthN / AuthZ | N/A | Single local user, no accounts |
| External dependencies | Callout | OCR engine and parsers are new packages (SC-004) |
| Compliance / regulated data | No Concern | No data leaves the browser |
| Operational / abuse | No Concern | Local only; size limit in R-001 |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | Sensitive data | Low | Screenshots with PII persist in browser storage | Shared machines expose them | Notice in UI (RK-2); "Delete all data" control | Yes |
| SC-002 | New attack surface | Med | OCR text, notes and exported Markdown could carry `javascript:` URLs or HTML | XSS in the app or in a Markdown viewer that opens the export | Render as text; allow only http/https links; escape on export | Yes |
| SC-003 | New attack surface | Med | Custom rules file is parsed and rendered | Malicious file could inject HTML or hang the parser | Treat as data, cap size (e.g. 256 KB), escape output | Yes |
| SC-004 | External dependencies | Low | New OCR/zip/Markdown packages | Supply-chain risk | Pin versions, use well-known packages | Yes |

## 12. Open Questions

I could not reach the user; each question carries the recommended answer used as an *Assumption*.

### Blocking (must resolve before technical design)

- [x] **Q-1** Rules file format: what columns and signals? *Recommended:* one Markdown table with columns `Verdict | When (conditions on findings) | Reason`, plus a "Signals" list defining finding fields; conditions are simple `field = value` / `field present` joined by AND. **Resolved in design (D-11).**
- [ ] **Q-2** Is folder watch required for the prototype? *Recommended:* P1 — the core loop works with upload.

### Non-blocking

- [ ] **Q-3** Treat OCR as non-AI? *Recommended:* yes (local, non-generative, user-reviewed).
- [x] **Q-4** Where does the separate claim-support judgment come from — rules or reviewer? *Recommended:* reviewer-entered claim statuses displayed separately; only the verdict comes from rules. **Resolved in design (D-20).**
- [ ] **Q-5** Pilot targets in §6? *Recommended:* as written; revisit after the first 20 examples.
- [ ] **Q-6** Confirm greenfield (no existing code). *Recommended:* yes.
- [x] **Q-7** "Strong overlap" for R-009? *Recommended:* design picks a word-overlap threshold and documents it. **Resolved in design (D-6).**
- [x] **Q-8** Export format: zip vs folder? *Recommended:* `.zip`. **Resolved in design (D-8).**

---

## Completeness Scorecard

Evaluated the source spec, then filled gaps: added testable criteria, limits, error behaviour, pilot targets, security triage and the out-of-scope list.

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Clear from source |
| Business Justification | 6/10 | Adequate; why-now weak |
| Users & Personas | 8/10 | Frequencies assumed |
| Requirements Clarity | 9/10 | All P0 have Given/When/Then |
| Scope Definition | 10/10 | Explicit in/out |
| Success Criteria | 7/10 | Targets assumed |
| Impact Analysis | 9/10 | Greenfield |
| Dependencies | 8/10 | Engine choice in design |
| Risks | 8/10 | |
| AI-Driven Profile | 10/10 | Explicit No |
| Security Callouts | 10/10 | All triaged |
| **Overall** | **94/110** | |

## Decision Log

| Decision | Alternative rejected | Why |
|----------|---------------------|-----|
| Work type: New Feature | Enhancement | No existing code |
| Not AI-driven | Tag OCR as multi-modal AI | Deterministic, local, user-reviewed |
| Folder watch P1 | P0 | Not needed for core loop |
| Export (R-010) removed (2026-12-03) | Keep it | User: "Drop export feature. It is not needed." The storage-full message now points to deleting notes |
| Worth watching? (R-011–R-016) removed from this version (2026-12-02) | Keep the form until a redesign lands | The user found it mostly empty with too many fields; a system-determined verdict comes back as its own feature |
| Ignore home-page URLs at detection only; a URL typed in the editor is kept | Ignore them everywhere | Typing a URL is a deliberate choice; OCR picks up stray site names |
| Upload limit 10 MB, PNG/JPEG/WebP | No limit | Bound storage and OCR time |
| Invalid rules → error, no fallback | Silently use last valid rules | Source: "Invalid rules surface an error" |
| Stack undecided | Pick one | User said "Let design decide" |
