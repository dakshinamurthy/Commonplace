# Saved on Instagram

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first.

## TL;DR

- **Problem:** the user's saved Instagram reels and posts are stuck in Instagram, where they can't be analysed, tagged or linked to other notes.
- **For:** the Commonplace user (one person, their own data), importing a few times a year.
- **MVP:** + New › "Saved on Instagram" reads Instagram's official "Download your information → Saved, JSON" export in the browser and turns each saved item into an Inbox draft with a fallback title, tags (author, collection) and a category (collection, else "Uncategorised"). Re-import skips items already in Commonplace.
- **Deferred:** Claude-suggested categories, captions via Meta oEmbed, editing the category, a Feeds screen, micro-courses.
- **Blocking open questions:** none.

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | juggernaut (with Claude) |
| **Date** | 2026-12-04 |
| **Status** | Approved (amended in design 2026-12-04) |
| **Work Type** | New Feature |
| **Issue** | N/A |
| **Feature Flag(s)** | N/A |
| **AI-Driven** | No |
| **AI Surface** | N/A |
| **Security Callouts** | 3 total — 3 traditional, 0 AI/LLM. See §11. |

---

## 1. Problem Statement

The user saves reels and posts on Instagram to come back to — recipes, design references, kids' learning ideas — but Instagram offers no way to search, tag, annotate or analyse them, and no official API for saved items. Logging in or scraping was rejected: it breaks Instagram's terms, risks the account and would mean storing a password. Instagram's own data export already contains every saved item (link, author, saved date, collection), so importing that file gets the items into Commonplace safely. Tags and a category on each item are the groundwork for the next feature, micro-courses (story-style lessons built from tagged and categorised items).

### User journey (MVP)

```mermaid
flowchart LR
    A[+ New › Saved on Instagram] --> B[Pick .zip or saved_posts.json]
    B --> C{Instagram saved export?}
    C -- yes --> D[Parse in browser, skip links already here]
    D --> E[Drafts in Inbox + summary: N added, M already here]
    C -- no / too large --> F[Error in dialog: This isn't an Instagram export / file too large]
```

*Caption: the MVP journey, from the signed-off prototype v4 (entry point A, straight to Inbox), with the main error path.*

## 2. Business Justification

### Verdict: Adequate (17/25)

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | The user asked for it and signed off a four-round prototype; saved items have no search or analysis on Instagram. | 4/5 |
| **Why now** | Next desired feature (micro-courses) depends on tagged, categorised imported items. | 3/5 |
| **Impact breadth** | One user (personal app); import is occasional, the items are used daily. | 2/5 |
| **Alternatives considered** | Login/scraping (rejected: terms, account risk, password), pasting links one by one via + New › URL (works, too slow for hundreds), Meta oEmbed (needs an app token; deferred for captions). | 4/5 |
| **Measurable outcome** | §6: 100% of saved items imported, 0 duplicates on re-import, within one week of merge. | 4/5 |
| **Total** | | **17/25** |

Challenged: "a personal app with one user" scores low on breadth; accepted because the app exists for this one user.

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| Collector | Commonplace's owner, a heavy Instagram saver | Get saved reels/posts into the Inbox with author, collection and category so they can be reviewed, tagged and later turned into micro-courses | Import every few months; reviews drafts daily |

## 4. Requirements

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | + New menu has a "Saved on Instagram" item that opens the import dialog (prototype v4, entry A). | Given the app is open, when the user opens + New, then "Saved on Instagram" is listed; when chosen, a dialog titled "Import saved items from Instagram" explains where to get the file and that it is read on this device and never uploaded. |
| R-002 | The user picks the export: a `.zip` from "Download your information" (JSON format) or a bare `saved_posts.json`; `saved_collections.json` is read too when present in the zip. It is parsed in the browser. | Given a valid export zip, when the user picks it, then no request carrying the file or its contents leaves the browser, and the items are read from `saved_posts.json` (and `saved_collections.json` if present). |
| R-003 | Each saved item becomes one Inbox link draft (source `link`, title already set, never fetched) with its `https://www.instagram.com/…` link. | Given an export with N saved items none already in Commonplace, when it is imported, then the Inbox gains N drafts, each with its item's link. |
| R-004 | A draft's title is the fallback "＠author · reel/post · saved <d Mon>"; no page-meta fetch is made for imported items. | Given an item by @slowfoodsunday, a reel saved 2026-03-04, when imported, then the draft title is "＠slowfoodsunday · reel · saved 4 Mar" and no `/api/page-meta` request is sent. |
| R-005 | Each draft carries tags: the author (without @) and, if saved in a collection, the collection name. Keep moves tags onto the note. | Given an item by @typeandgrid in collection "Design", when imported, then the draft's tags are `typeandgrid`, `Design`; when kept, the note has the same tags. |
| R-006 | Each draft has exactly one category, stored as the tag `category:<collection>` or `category:Uncategorised`, shown read-only ("Category: Recipes") and hidden from the editable Tags field; Keep and tag edits preserve it (design D-4, D-8). | Given an item in collection "Recipes", when imported, then its category is "Recipes"; given an item in no collection, its category is "Uncategorised"; the draft view shows it without an edit control. |
| R-007 | Re-import skips links already in Commonplace (any draft or note with that URL). | Given an export already imported once, when the same or a newer export is imported, then only items whose link isn't in any draft or note are added, and the summary counts the rest as "already here". |
| R-008 | A file that isn't an Instagram saved export shows a clear error and creates nothing. | Given `holiday-photos.zip` with no `saved_posts.json`, when picked, then the dialog says "This isn't an Instagram export. holiday-photos.zip has no saved_posts.json." and the Inbox is unchanged. |
| R-009 | Limits: files over 50 MB or exports with more than 5,000 items are refused with a message; nothing is created. | Given a 60 MB file, when picked, then the dialog says the file is too large (limit 50 MB) and the Inbox is unchanged. |
| R-010 | After import the dialog closes and a summary is shown: "N added, M already here". | Given 6 new and 14 known items, when imported, then the summary reads "6 added, 14 already here". |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-100 | An instagram.com link draft shows "The caption isn't available from Instagram; add your own notes." | Given an imported draft, when opened, then the hint is shown. |

### P2 - Nice to Have

None.

## 5. Scope

### In-Scope

- + New › "Saved on Instagram" and its dialog (pick, error, summary).
- Reading `.zip` and `saved_posts.json` (+ `saved_collections.json`) in the browser.
- Drafts gain `tags` and `category`; notes gain `category`; source `instagram`.
- Duplicate skip against existing drafts and notes.

### Out-of-Scope

- Logging in to Instagram, scraping, or any request to Instagram.
- Images or thumbnails of saved items.

### Deferred

- Claude-suggested categories (free, reusing existing ones) — needs an AI endpoint and evals.
- Captions via Meta oEmbed.
- Editing the category.
- A Feeds screen and its upload-icon button (prototype v4 option B).
- Micro-courses.

## 6. Success Metrics

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Items imported from the user's own export | 100% of entries in `saved_posts.json` appear as drafts | Within one week of merge | User compares the summary's "added" count with the export's item count |
| Duplicates on re-import | 0 | Same import session | Re-import the same file; summary shows "0 added" |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| # | Existing Behavior | Proposed Change | Intentional? | Migration Plan |
|---|-------------------|-----------------|:------------:|----------------|
| 1 | `Draft` has no tags (`src/notes/types.ts`); the reviewer types tags in the draft form. | Drafts may carry `tags`; the draft form starts with them. | Yes | Old drafts read as `[]`. |
| 2 | No category anywhere. | Drafts and notes gain optional `category`. | Yes | Missing reads as none; DuckDB schema adds nullable columns (`server/store/schema.ts`). |
| 3 | `Source` is `'screenshot' \| 'link'`. | Adds `'instagram'`; such drafts are never fetched by page-meta. | Yes | None. |
| 4 | + New lists Upload and URL. | Adds "Saved on Instagram". | Yes | None. |

### 7b. Content Rules Impact

| Rule | Current Behavior | Impact | Action Needed |
|------|-----------------|--------|--------------|
| Link drafts are fetched for title | `src/capture/addLink.ts` fetches https links | Changed: not for `instagram` source | Update |
| Category | none | New rule: collection else "Uncategorised" | Add |

### 7c. Authorization / Permission Impact

No authorization changes. Single-user app.

### 7d. Approval Workflow Impact

No. Drafts still go through Inbox review (Keep / Discard) as today.

### 7e. API Contract Impact

| Endpoint | Change Type | Backward Compatible? | Consumers Affected |
|----------|------------|:--------------------:|-------------------|
| `/api/store` drafts/notes | Modified: optional `tags`, `category` on drafts, `category` on notes | Yes | `src/notes/` |

### 7f. Shared / Synced Copies Impact

N/A.

### 7g. Feature Flag Interactions

No flag.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| Instagram's export JSON shape (`saved_saved_media`, `string_map_data`) | External | Meta | Medium — undocumented; may change |
| Zip reading in the browser (library or `DecompressionStream`) | Technical | Design | Low |
| Store server (ADR 0008) | Technical | Commonplace | Low |

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Export format changes | Med | High | Parser tolerant of missing fields; clear error; fake fixtures for both known shapes |
| Hundreds of drafts flood the Inbox | Med | Med | Summary count; Discard per draft (bulk actions deferred) |
| Caption-less drafts are hard to review | High | Med | Author, collection, category and link shown; captions deferred to oEmbed |

## 10. AI-Driven Feature Profile

### Verdict: No

No LLM, agent, retrieval, or AI-generated content surface in this feature. Claude-suggested categories were chosen, then deferred by the user to keep the MVP local.

## 11. Security Challenge & Callouts

> **Non-blocking.** This section surfaces concerns early. The formal verdict belongs to `security`.

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data (PII / PHI / PCI / secrets) | Callout | Export may hold other personal files; only the saved files are read and nothing is uploaded (SC-003). |
| New attack surface | Callout | Untrusted user-picked file (SC-001, SC-002). |
| AuthN / AuthZ | N/A | No login; nothing sent to Instagram. |
| External dependencies | No Concern | A zip library, if any, is decided and pinned in design. |
| Compliance / regulated data | N/A | Personal use. |
| Operational / abuse | Callout | Zip bomb / huge file (SC-001). |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | Operational / abuse | Med | Huge file or zip bomb freezes the tab | File is untrusted | Check size before reading; cap decompressed size of the JSON entries; cap 5,000 items | Yes |
| SC-002 | New attack surface | Med | Author, collection, URL strings from the file are shown and stored | Untrusted content | Render as text only (ADR 0006); accept only `https://www.instagram.com/` URLs; trim and cap string lengths | Yes |
| SC-003 | Sensitive data | Low | Export zip contains unrelated personal data | Users export more than Saved | Read only `saved_posts.json` / `saved_collections.json`; never upload the file | Yes |

## 12. Open Questions

### Blocking (must resolve before technical design)

None.

### Non-blocking (can resolve during implementation)

- [ ] Exact JSON shape of `saved_collections.json` in current exports (fake fixtures cover the documented shape).
- [ ] Whether to name the new ADR's zip approach (library vs `DecompressionStream`) — design.

---

## Completeness Scorecard

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Prototype-backed |
| Business Justification | 7/10 | Adequate; single user |
| Users & Personas | 8/10 | One persona, clear |
| Requirements Clarity | 9/10 | All P0 testable |
| Scope Definition | 10/10 | Deferred explicit |
| Success Criteria | 9/10 | Numeric, time-boxed |
| Impact Analysis | 9/10 | Schema change noted |
| Dependencies | 8/10 | Export format risk |
| Risks | 8/10 | |
| AI-Driven Profile | 10/10 | Explicit No |
| Security Callouts | 10/10 | Triaged |
| **Overall** | **97/110** | |
