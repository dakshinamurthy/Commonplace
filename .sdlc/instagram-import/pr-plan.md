# Saved on Instagram — PR Plan

## TL;DR

One PR, the existing [#19](https://github.com/dakshinamurthy/Commonplace/pull/19): `claude/instagram-import-ac6d02` → `main`. The feature is small and self-contained (code review: "no split is suggested"). The user skipped GitHub issues.

| PR | Branch | Base | Tasks | Review first |
|----|--------|------|-------|--------------|
| #19 | `claude/instagram-import-ac6d02` | `main` | T-001 to T-004, security fixes F-1 to F-4, code review #1 and #2, merge of `main` (folder watch, PR #20) | `server/store/` (the `draft.tags` column is shared with Claude's suggestions; new `POST /drafts/import`) |

## Files in PR #19 (against `main`)

- `.sdlc/instagram-import/feature-spec.md`
- `.sdlc/instagram-import/pr-plan.md`
- `.sdlc/instagram-import/pr-sync.md`
- `.sdlc/instagram-import/progress.yaml`
- `.sdlc/instagram-import/prototype/feedback.md`
- `.sdlc/instagram-import/prototype/v1/index.html`
- `.sdlc/instagram-import/prototype/v2/index.html`
- `.sdlc/instagram-import/prototype/v3/index.html`
- `.sdlc/instagram-import/prototype/v4/index.html`
- `.sdlc/instagram-import/review-code.md`
- `.sdlc/instagram-import/security-review.md`
- `.sdlc/instagram-import/tasks.md`
- `.sdlc/instagram-import/technical-design.md`
- `.sdlc/instagram-import/test-plan.md`
- `.sdlc/instagram-import/user-flows.md`
- `docs/adr/0009-saved-instagram-items-come-from-the-official-export.md`
- `docs/architecture.md`
- `e2e/instagram-import.spec.ts`
- `e2e/url-notes.spec.ts`
- `package-lock.json`
- `package.json`
- `server/store/draftsStore.ts`
- `server/store/importDrafts.test.ts`
- `server/store/importDrafts.ts`
- `server/store/routes.ts`
- `server/store/suggest.test.ts`
- `server/store/suggest.ts`
- `src/capture/importInstagram.test.ts`
- `src/capture/importInstagram.ts`
- `src/capture/index.ts`
- `src/capture/instagram/fakeExport.ts`
- `src/capture/instagram/parseSaved.test.ts`
- `src/capture/instagram/parseSaved.ts`
- `src/capture/instagram/readExport.test.ts`
- `src/capture/instagram/readExport.ts`
- `src/notes/category.test.ts`
- `src/notes/category.ts`
- `src/notes/drafts.ts`
- `src/notes/index.ts`
- `src/notes/types.ts`
- `src/ui/Icon.tsx`
- `src/ui/InstagramDialog.tsx`
- `src/ui/NewMenu.tsx`
- `src/ui/inbox/DraftReview.tsx`
- `src/ui/inbox/useDraftForm.ts`
- `src/ui/notes/NoteAttributes.tsx`
