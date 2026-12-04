# Saved on Instagram — PR Sync

| PR | State | Branch | Issues | Last synced |
|----|-------|--------|--------|-------------|
| [#19](https://github.com/dakshinamurthy/Commonplace/pull/19) | open, not merged; auto-merge off | `claude/instagram-import-ac6d02` → `main` | skipped by the user | 2026-12-04, after merging `origin/main` (`abea4e8`, folder watch) |

## Merge of `main` into the branch (2026-12-04)

Merged, not rebased (the PR was pushed and reviewed). 11 files conflicted with PR #20:

| File | Resolution |
|------|------------|
| `server/store/schema.ts` | One `draft.tags VARCHAR[]` column: main's line (nullable, no default); the branch's duplicate `ALTER` dropped. Main's `folder_file` table and `suggest_status` column kept. |
| `server/store/draftsStore.ts` | Main's `suggestStatus` read and write kept; `draftOf` maps a NULL `tags` to `[]` (main's UI already reads `draft.tags ?? []`). |
| `server/store/routes.ts` | Both `POST /drafts/import` and `POST /drafts/:id/suggest`, plus main's folder routes. |
| `src/notes/types.ts` | Main's `tags?` and `suggestStatus?`; the comment covers both uses of `tags`. |
| `src/notes/drafts.ts`, `src/notes/index.ts`, `src/capture/index.ts` | Both sides' exports (`importDrafts`, `suggestTitleAndTags`, `importInstagram`, `validateUpload`, `logFailure`). |
| `src/ui/NewMenu.tsx` | Four items: Upload, URL, Folder, Saved on Instagram. |
| `e2e/url-notes.spec.ts` | E2E-001 expects four items in that order. |
| `src/ui/inbox/useDraftForm.ts` | Main's version (tags come from `ocrValues`, refilled when Claude's suggestions arrive) with `withoutCategory` in `ocrValues` and `keepCategory` on Keep, so imported drafts' categories stay read-only. |
| `docs/architecture.md` | The `draft` row names both: Claude's suggested title and tags, or an imported item's tags. |

Also added: `server/store/suggest.ts` strips a leading `category:` from Claude-suggested tags, so a suggestion (steered by untrusted OCR text) can't become an item's category. Test: `suggest.test.ts` "a suggested tag cannot claim the category: prefix".

Checks after the merge: lint and typecheck clean; vitest 381 passed; Playwright 205 passed (full suite, dev and preview).
