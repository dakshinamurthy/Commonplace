# URL Notes - Task Breakdown

> Inputs: [feature-spec.md](feature-spec.md), [technical-design.md](technical-design.md), [user-flows.md](user-flows.md), [test-plan.md](test-plan.md), `docs/architecture.md`, ADR 0007. Every test case is assigned to exactly one task.

## TL;DR

- **10 tasks:** 8 P0, then 2 P1 (T-009, T-010) last. **T-000 is a precondition, not code:** `feature/delete-and-urls` and `feature/personal-ui` signed off and merged, then this branch rebased.
- **Tracer bullet: T-004**, the first end-to-end path: + New › URL › fetched draft › Keep › link note.
- **Critical path:** T-001 → T-002 → T-003 → T-004 → T-005 → T-006.
- **Riskiest:** T-002 (the endpoint in both Vite servers) and T-001 (records without a screenshot everywhere one was assumed).

## Summary

| Metric | Value |
|--------|-------|
| Total tasks | 10 (8 P0, 2 P1) |
| Complexity | S: 5, M: 5 |
| Starting frontier | T-001 (after T-000) |

## Dependency Graph

```mermaid
flowchart LR
    T000[T-000 merge prerequisites] --> T001[T-001 data model]
    T001 --> T002[T-002 endpoint] --> T003[T-003 pagemeta + addLink]
    T003 --> T004[T-004 + New and URL flow: tracer]
    T004 --> T005[T-005 link cards and icons]
    T004 --> T007[T-007 export]
    T004 --> T008[T-008 wording, demo, docs]
    T005 --> T006[T-006 Upload dialog, Inbox]
    T004 --> T009[T-009 duplicate link P1]
    T002 --> T010[T-010 YouTube P1]
```

## Task List

| ID | Task | Blocked by | Size | Modules | Cases |
|----|------|-----------|------|---------|-------|
| T-001 | Notes without a screenshot: `source`, optional `attachmentId` | T-000 | M | notes | TC-001, TC-002, TC-003 |
| T-002 | `/api/page-meta` endpoint in dev and preview | T-001 | M | server, config | TC-004, TC-006, TC-007, TC-008 |
| T-003 | `pagemeta` client and `capture.addLink` | T-002 | M | pagemeta, capture | TC-009, TC-010, TC-011 |
| T-004 | + New menu and URL dialog to a kept link note (tracer) | T-003 | M | ui | E2E-001, E2E-002, E2E-004, E2E-005 |
| T-005 | Link cards with edit and delete icons; icon note actions | T-004 | M | ui, notes | TC-014, E2E-006, E2E-007 |
| T-006 | Upload dialog; Inbox as a grid of draft cards with a split view (R-013, v7) | T-005 | M | ui | E2E-003, E2E-011 |
| T-007 | Export link notes | T-004 | S | export | TC-012 |
| T-008 | Privacy wording, demo behaviour, README | T-004 | S | ui, docs | E2E-008, E2E-010 |
| T-009 | Duplicate link warning (P1) | T-004 | S | related, ui | TC-013, E2E-009 |
| T-010 | YouTube title and channel (P1) | T-002 | S | server | TC-005 |

## Task Details

### T-001: Notes without a screenshot
**Delivers:** drafts and notes can be links with no image; old records still read as screenshots.
- [ ] `Source` type; `source?` and optional `attachmentId` on `Draft` and `Note`; `sourceOf()` defaults to `'screenshot'`.
- [ ] `saveDraft(draft, attachment?)`, `keepPrepared`, `discardDraft`, `deleteNote` handle no attachment; `addImage` sets `source: 'screenshot'`.
- [ ] `NoteView` and `DraftReview` skip the image when there is none. No `DB_VERSION` change.
**Likely files:** `src/notes/types.ts`, `drafts.ts`, `deleteNote.ts`, `src/capture/addImage.ts`, `src/ui/useAttachmentUrl.ts`.

### T-002: The endpoint
**Delivers:** `GET /api/page-meta?url=` in `npm run dev` and `npm run preview`, per the design's response table; https only; head parsing per D-4.
- [ ] `server/pageMeta.ts` (handler + head parser), a Vite plugin with `configureServer` and `configurePreviewServer` in `vite.config.ts`; not in `vite.demo.config.ts`.
- [ ] Headers test (E2E-019) still passes: the CSP is unchanged.

### T-003: `pagemeta` and `addLink`
**Delivers:** `fetchPageMeta(url)`; `capture.addLink(raw)` saves a link draft and fills it from the fetch (or marks it failed); `isHomePage` exported from `detectUrls.ts`.
- [ ] Architecture map rule `capture → pagemeta` respected (the trace test checks it).

### T-004: + New and the URL flow (tracer bullet)
**Delivers:** `NewMenu.tsx` in the header with Upload and URL; `UrlDialog` with its messages; the link draft review (link card, status line, fields); Keep makes a link note shown with its link card.
- [ ] E2E stubs `/api/page-meta` with `page.route`.

### T-005: Link cards and icons
**Delivers:** `LinkCard.tsx`, `Icon.tsx`; every link on notes and screenshot drafts is a card with pencil and bin; the note title row uses icon buttons with `aria-label`s; the existing Remove links are replaced.
- [ ] Hostile-content sweep (E2E-018) extended: a fetched title with markup is text; link card hrefs pass `SafeLink`.

### T-006: Upload dialog and the Inbox grid
**Delivers:** `UploadDialog` (choose, drop, paste; disabled until a file; dropped-link message) reusing `useUpload`; the Inbox upload box removed; demo keeps Upload disabled. The Inbox becomes a grid of draft cards; a card opens the split view (cards in a column, review on the right); ✕ or Escape closes it (R-013, D-11, prototype v7).

### T-007: Export link notes
**Delivers:** D-10 front matter and body; no `attachments/` entry.

### T-008: Wording, demo, docs
**Delivers:** R-009 notice and draft line; demo URL flow ends in the R-005 message (D-6); README privacy and "Deploying" (no `/api/page-meta` on a static host).

### T-009: Duplicate link warning (P1)
**Delivers:** `isDuplicateLink` in `src/related/repeated.ts`; the draft hint; exact match wins over text overlap.

### T-010: YouTube (P1)
**Delivers:** oEmbed path in the handler.

## Coverage Check

All 25 cases in `test-plan.md` are assigned once: TC-001–TC-014 and E2E-001–E2E-011.

## Open Questions (user to check)

- T-000 needs `feature/delete-and-urls` and `feature/personal-ui` signed off and merged before T-001 starts.
- P1 tasks T-009 and T-010: build them, or stop after the P0 tasks?
