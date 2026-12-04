# Saved on Instagram — Tasks

## TL;DR

Four vertical slices, each one ending in green tests: T-001 data and store route, T-002 parsing, T-003 dialog and import end to end, T-004 read-only category in review and notes.

| Task | What | Tests | Blocked by |
|------|------|-------|-----------|
| T-001 | `draft.tags` column, tags in drafts store and types; `importDrafts` store fn + `POST /drafts/import` + validator; `notes.importDrafts` client | UT-10, UT-11, UT-12 | — |
| T-002 | Add `fflate` (pinned); `src/capture/instagram/` readExport, parseSaved, toDraft; `importInstagram` in capture | UT-01–UT-08 | — |
| T-003 | NewMenu item + `InstagramDialog`; ADR 0009 in architecture map | E2E-01 (import part), E2E-02, E2E-03, E2E-05 | T-001, T-002 |
| T-004 | `src/notes/category.ts`; draft form starts with tags, read-only Category line, caption hint; NoteAttributes keeps the category | UT-09, E2E-01 (review part), E2E-04 | T-001 |

Done for every task: lint, typecheck, unit and e2e tests pass.

## Status (build, 2026-12-04)

All four tasks are **done**. Every linked test went red then green; lint, typecheck, 318 unit tests and 183 e2e tests (dev and preview) pass.

| Task | Status | Files changed |
|------|--------|---------------|
| T-001 | done | server/store/schema.ts, server/store/draftsStore.ts, server/store/importDrafts.ts (new), server/store/importDrafts.test.ts (new), server/store/routes.ts, src/notes/types.ts, src/notes/drafts.ts, src/notes/index.ts |
| T-002 | done | package.json, package-lock.json (fflate 0.8.2), src/capture/instagram/{parseSaved,readExport,fakeExport}.ts (new) + tests, src/capture/importInstagram.ts (new) + test, src/capture/index.ts |
| T-003 | done | src/ui/NewMenu.tsx, src/ui/InstagramDialog.tsx (new), src/ui/Icon.tsx, e2e/instagram-import.spec.ts (new), e2e/url-notes.spec.ts (menu now has 3 items), docs/architecture.md, docs/adr/0009 (new) |
| T-004 | done | src/notes/category.ts (new) + test, src/ui/inbox/useDraftForm.ts, src/ui/inbox/DraftReview.tsx, src/ui/notes/NoteAttributes.tsx |

Build deviations from the design:
- R-010: the app has no toast component, so the summary shows in the dialog (`role="status"`), and Done opens the Inbox.
- D-10: author ≤ 50 and collection ≤ 41 characters, and tags are lowercased at import, because `noteFields.ts` caps tags at 50 and lowercases them on Keep.
- SC-001: fflate `unzipSync` (not async `unzip`) so an entry that lies about its size can't inflate past its declared, capped size.
