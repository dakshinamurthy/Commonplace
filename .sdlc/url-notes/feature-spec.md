# URL Notes

## TL;DR

- **What:** a link becomes a note of its own. **+ New ▾ › URL** takes a link, fetches the page's title and summary at once, and opens a draft to review and Keep, beside the existing **+ New ▾ › Upload** for screenshots.
- **Why:** links are saved often, and today a link only gets in by screenshotting it and hoping OCR reads it whole.
- **Shape:** signed-off prototype v7 (`prototype/v7/index.html`; v6 until 2026-12-03). Every link on every note is a bordered card with edit and delete icons; the note's own Edit and Delete are icons.
- **Changes to today:** notes no longer always have a screenshot; the app goes online for one thing, fetching a link's page over https; the Inbox upload box moves under **+ New**.
- **Not AI-driven.** Titles come from the page's own metadata.
- **Open for design:** how the fetch runs (a web page cannot read most other sites, and the CSP allows only the app's own origin); the demo; duplicate URLs.

## Feature Specification

| Field | Value |
|-------|-------|
| **Feature** | URL notes |
| **Work Type** | Enhancement |
| **Existing code** | `src/capture/`, `src/notes/`, `src/ui/inbox/`, `src/ui/notes/`, `src/ui/App.tsx`, `src/export/` |
| **Source** | User request "Can we expand the app to include URL as a note"; `bob-prototype` v1–v6, v6 signed off 2026-12-02 |
| **Definition of done** | Waived by the user ("No DoD for spec") |
| **Status** | Draft for approval |

## 1. Problem Statement

People save links to posts, docs and videos as often as screenshots. Commonplace only takes screenshots, so a link is saved by screenshotting the page and relying on OCR to read the address whole; a link that wraps or is cut off is lost, and nothing describes what the page is. Users need to add a link directly and get a note that says what it is.

### User journey (MVP)

From prototype v6.

```mermaid
flowchart LR
    A[+ New ▾] --> B{Upload or URL}
    B -->|URL| C[URL pop-up: paste link, Add]
    C -->|not a link / home page| C
    C --> D[Draft: fetching title and summary…]
    D -->|fetched| E[Review draft: title, text, tags filled]
    D -->|site refuses, or not https| F[Draft empty: Couldn't get this page's title. Type it yourself.]
    F --> E
    E -->|Keep| G[Note: link card with edit and delete icons]
    E -->|Discard| H[Inbox]
    B -->|Upload| I[Upload pop-up: choose, drop or paste image] --> J[Screenshot draft, as today]
```

## 2. Business Justification

### Verdict: Adequate

| Criterion | Assessment |
|-----------|-----------|
| Problem severity | Medium: links are saved through a lossy workaround (screenshot + OCR). |
| Evidence | The user's own example: a screenshot whose three links all wrapped, and two came out cut short before the wrap fix. |
| Cost of doing nothing | Links keep arriving incomplete or without a description; users retype them. |
| Alternatives considered | A bookmarklet that pre-fills **+ New › URL** (deferred); fully local titles guessed from the address (prototype variant A, rejected by the user for B). |

**Claims challenged and left as risks** (no answer given; checked in the pilot, §6):
- RK-1 "Links are what users save most." If screenshots dominate, this is a convenience, not a gap.
- RK-2 "Fetched titles are good enough to keep without retyping." If most are retyped, fetching adds little.

## 3. Target Users / Personas

The single Commonplace user (one person, one desktop browser), saving links from what they read and watch, several times a day.

## 4. Requirements

Screen references are to prototype v6.

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | **+ New ▾** menu in the header on every screen, with **Upload** and **URL** (v6 header) | Given any screen, When the user opens **+ New**, Then they see Upload and URL; clicking outside or pressing Escape closes the menu. |
| R-002 | **Upload** opens its own pop-up for a screenshot (v6 Upload pop-up) | Given the Upload pop-up, When the user chooses, drops or pastes a PNG, JPEG or WebP ≤ 10 MB and presses Upload, Then a screenshot draft opens exactly as today. Upload is disabled until a file is chosen; a link dropped here says "That is a link. Use + New › URL to add it."; Cancel adds nothing. |
| R-003 | **URL** opens its own pop-up for a link (v6 URL pop-up) | Given the URL pop-up, When the user enters `https://github.com/alesha-pro/tools` and presses Add (or Enter), Then a URL draft opens. Add is disabled while empty; "not a link" shows "Paste a full address that starts with http:// or https://."; a home page (`https://x.com`) shows "x.com is a home page. Paste the address of the page itself."; the pop-up stays open on an error; Cancel adds nothing. |
| R-004 | Add fetches the page's title and summary at once, **https links only** (v6 Review draft) | Given an https link to a page with a title, When the draft opens, Then it shows "Getting the title and summary…" and then fills Title and Text from the page. Given an http link, Then nothing is fetched. |
| R-005 | A failed fetch never blocks saving (v6 Review draft, x.com) | Given a site that refuses, an http link or no network, When the draft opens, Then it shows "Couldn't get this page's title. Type it yourself." and the user can fill the fields and Keep. |
| R-006 | Keep makes a URL note with no screenshot (v6 Note) | Given a URL draft with a title, When the user keeps it, Then a note is saved with its one link, appears in Notes marked `LINK`, and is found by search on its title, text, tags and link. |
| R-007 | Every link on a note or draft is a bordered card with **edit** and **delete** icons (v6 Links) | Given a note or a screenshot draft with links, Then each link shows as a card with the site, the full address as a link opening in a new tab, a pencil and a bin. Pencil edits the address in place (Save, Cancel, Enter, Escape) and refuses one that is not http(s); bin removes that link. |
| R-008 | The note's Edit and Delete are icons (v6 Note header) | Given a note, Then Edit and Delete show as a pencil and a bin beside the title, each with a text label for screen readers; Delete still asks before deleting. |
| R-009 | The privacy wording says what actually happens | The notice and README read: "Your notes, screenshots and tags stay in this browser. Commonplace only goes online to fetch the title of a link you add." The draft shows one line: "Title and summary come from the page itself." |
| R-013 | The Inbox is a grid of draft cards; a card opens a split view (added 2026-12-03, v7) | Given drafts in the Inbox, Then each shows as a card with its kind (link or screenshot), title or status, site or file, and time added. When the user clicks a card, Then the cards move to a column on the left with that card marked and its review opens on the right; another card switches the review; ✕ or Escape returns to the grid. Keep or Discard removes the card. |
| R-010 | URL notes export like any note | Given a URL note, When the user exports, Then its `.md` has the title, tags, capture date and link in front matter and no image reference. |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-011 | A link already saved is flagged (v6 Review draft) | Given a note that has `https://github.com/alesha-pro/tools/tree/main/colab-g4-glm53`, When a draft has the same link, Then it shows "You may already have this: <note title>" with a link to it. |
| R-012 | YouTube links get their title and channel | Given a `youtube.com/watch` or `youtu.be` link, When fetched, Then Title is the video title and Text names the channel. |

### P2 - Nice to Have

None.

## 5. Scope

### In-Scope

- R-001 to R-012. One user, one desktop browser, data in that browser.

### Out-of-Scope

- Fetching http (non-https) links.
- Saving a copy of the page's content, screenshots of the page, or watching for page changes.
- Worth watching? for URL notes (removed from this version).

### Deferred

- A bookmarklet ("Save to Commonplace") that opens **+ New › URL** with the current page filled in.

## 6. Success Metrics

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Time to save a link as a note | ≤ 15 s from **+ New** to Keep, 9 of 10 tries | At handoff | Timed by the user on their machine |
| Fetch success | A title for ≥ 8 of 10 real links | First week of use | Count drafts filled by fetch ÷ URL drafts |
| Titles kept as fetched (RK-2) | Recorded, no target | First week of use | Count notes whose title was not edited before Keep |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| Today | After | Intentional | File |
|-------|-------|-------------|------|
| Every draft and note has a screenshot: `attachmentId` is required | URL drafts and notes have none; the field becomes optional | Yes | `src/notes/types.ts:10,23` |
| Keep requires the draft's image | Keep works without one for a URL draft | Yes | `src/notes/drafts.ts:41` |
| Note page and draft review always load an image | They skip it for URL notes | Yes | `src/ui/notes/NoteView.tsx:44`, `src/ui/inbox/DraftReview.tsx:13` |
| Export adds each note's image | URL notes export without one | Yes | `src/export/buildExport.ts:22` |
| The upload box sits in the Inbox | It moves under **+ New › Upload** | Yes | `src/ui/inbox/` |
| URLs are a plain list with a text Remove | Link cards with edit and delete icons | Yes | `src/ui/notes/NoteView.tsx`, `src/ui/inbox/DraftReview.tsx` |
| Note Edit and Delete are text buttons | Icon buttons with text labels | Yes | `src/ui/notes/NoteView.tsx`, `src/ui/notes/DeleteNote.tsx` |
| No outside network calls; CSP `connect-src 'self'` | The app fetches an https page on Add | Yes | `vite.config.ts`, README |
| README: nothing leaves your machine | R-009 wording | Yes | `README.md`, `src/ui/App.tsx` notice |
| The demo works offline from a file | The demo cannot fetch | Open (Q-2) | `vite.demo.config.ts` |
| "You may already have this" compares text overlap | It also matches an identical link | Yes (R-011) | `src/related/repeated.ts` |

Notes: `DeleteNote.tsx` and the link-remove code arrive with the unmerged `feature/delete-and-urls` branch; design must build on it once merged.

### 7b–7g

Not applicable: no content rules, roles, approval workflow, external API contract, synced copies or feature flags in Commonplace.

## 8. Dependencies

- `feature/delete-and-urls` (note delete, link remove, clickable links) merged to main first.
- `feature/personal-ui` (the look v6 uses) merged first, or the cards and icons are built in the current look.

## 9. Risks & Mitigations

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|------------|--------|------------|
| RK-1 | Links are not saved often enough to justify this | Low | Medium | Pilot metric §6 |
| RK-2 | Fetched titles are mostly retyped | Medium | Low | Pilot metric §6; the draft is always editable |
| RK-3 | Many sites refuse to be read (login walls, CORS) | High | Medium | R-005: a failed fetch never blocks saving |
| RK-4 | **Accepted by the user:** an https link to a private address (e.g. `https://192.168.1.1/admin`) is fetched | Low | Low | None, by the user's choice ("too constraining"). Revisit if Commonplace is ever hosted for others. |

## 10. AI-Driven Feature Profile

### Verdict: No

Titles and summaries come from the page's own metadata, not a model.

## 11. Security Challenge & Callouts

### 11a. Traditional Security Categories

| Category | Status |
|----------|--------|
| Injection / untrusted content | No Concern: fetched text is untrusted and is rendered as text under the existing ADR 0006 |
| Network access | https only (R-004); private addresses accepted as RK-4 by the user |
| Data exposure | No Concern: only the link's own site is contacted; notes stay in the browser (R-009) |
| Others | N/A |

### 11c. Callouts Table

No security callouts surfaced during spec. `security` Security Review still runs if chosen.

## 12. Open Questions

### Blocking (must resolve before technical design)

- **Q-1 How the fetch runs.** A web page cannot read most other sites (CORS), and the CSP allows only the app's own origin. Design decides the mechanism (for example a small local helper), and how the app behaves when it is not available (R-005 applies).

### Non-blocking (can resolve during implementation)

- **Q-2 The demo.** Recommended: no fetch in the demo; URL drafts open empty with the R-005 message.
- **Q-3 Duplicate links.** Recommended: warn only (R-011), never refuse.

## Completeness Scorecard

| Area | Status |
|------|--------|
| Problem specific, users with frequency | Done |
| P0 requirements testable (Given/When/Then) | Done, R-001 to R-010 |
| Scope, out-of-scope, Deferred explicit | Done |
| Success metric with number, method, timeframe | Done |
| Business justification verdict with evidence | Adequate; two claims left as risks |
| Impact on existing behaviour, with files | Done, 11 changes |
| Security and failure behaviour stated | Done |

## Decision Log

| Decision | Alternative rejected | Why |
|----------|---------------------|-----|
| + New menu with separate Upload and URL pop-ups | One combined box (v2); one combined pop-up (v3) | User: keeps the flows isolated and easy to test |
| Fetch title and summary, automatically on Add | Title guessed locally (variant A); a Fetch button (v5) | User chose B, then "Fetch automatically" |
| Privacy wording R-009 | A warning that the site learns the address | User: the warning was misleading; their data never leaves |
| https only; no further fetch constraints | Private-address refusal, time-out and size caps as requirements | User: "too constraining"; RK-4 records the accepted risk |
| Link cards with edit and delete icons; icon note actions | Text buttons | User feedback on v5, signed off in v6 |
