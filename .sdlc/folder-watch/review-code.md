# Review: folder watch (feature/folder-watch), before the PR

**TL;DR — Approve after fixes.** Reviewed before opening a PR. Read-once, atomicity and rendering were sound; four major gaps (no way out after a refused permission, one bad file stopping Sync, a trusting server route, same-named folders colliding) are fixed with tests. A few minor items stay open.

- Scope: `origin/main...HEAD`. Review model: Sonnet (code) + Opus (meta-review, fixes).

## Findings

| # | Severity | Where | Finding | Status |
|---|----------|-------|---------|--------|
| 1 | Major | SyncFolder, folderAccess | After a refused permission there was no way to pick another folder; a moved or deleted folder gave only "Could not sync". | Fixed: "Choose another folder" after a refusal or failure; a folder that is gone counts as none, so Sync opens the picker |
| 2 | Major | syncFolder, folderNote | One bad file (huge markdown, unreadable, store error) stopped the whole Sync, every time, and lost the notes already added from the list. | Fixed: each file fails on its own with its name and reason; markdown over 1 MB is skipped; the rest are read |
| 3 | Major | routes `/folder/files` | The route wrote what it was sent: note id (could overwrite a note), fields, URLs, image type and size unchecked. | Fixed: the store makes ids and times; every field, URL scheme, title length, image type and 10 MB size checked; tests for each refusal |
| 4 | Major | syncFolder | Files were known by folder name, so two folders named alike collided. | Fixed: each chosen folder gets its own id; files are known by that id and their name |
| 5 | Minor | migrations.ts | A failure inside the rebuild left the transaction open. | Fixed: rolls back and raises |
| 6 | Minor | SyncFolder | Live regions mounted with their text; `disabled` dropped focus during a Sync. | Fixed: both regions always on the page; `aria-busy` instead of `disabled` |
| 7 | Minor | SyncFolder, syncFolder | Two requests per file, no progress and no cap for very large folders. | Open |
| 8 | Minor | tests | No unit test of folderAccess; the real permission lifecycle (a prompt needing a click) is only scripted in E2E. | Open |

## Known limits (stated, not defects)
- A file is known by the folder's id and its name: a renamed file is read again as new; a file edited after it was read is not read again (DoD-4 as written).
- Only the folder's top level is read; images become notes named after the file, without their text read.
- Chromium browsers only (File System Access API); others are told so.

## Meta-review
Findings 1–4 confirmed in the code before fixing. While fixing, two of my own test runs reused a still-running slow-store run's servers and stale build; the run was stopped and every check re-run alone.

---

# Delta review: d922465..fbe20c3 (+ → Folder, You filters, folder images as drafts, Claude suggestions, digest files)

**TL;DR — Approve after fixes.** Sonnet reviewed the 40 changed files and found no Critical issues and four Major ones, all now fixed with tests. Five Minor items are open as follow-ups.

| # | Severity | Where | Finding | Status |
|---|----------|-------|---------|--------|
| D1 | Major | failInterruptedOcr, DraftReview | A reload between OCR and the suggestion left "Claude is suggesting…" for good. | Fixed: on load, drafts still waiting are asked again; the store runs each once |
| D2 | Major | folder/digest.ts | The front-matter regex backtracked quadratically (4 s at 12,000 lines). | Fixed: line-by-line scan of the first 40 lines; timing test on 50,000 lines |
| D3 | Major | suggest.ts, claude.ts | Only `--tools ""` hardened the run; MCP servers, skills, project settings and session history still applied. | Fixed: `--strict-mcp-config --disable-slash-commands --no-session-persistence`, run from the temp dir, output capped at 1 MB, stderr in the error; checked against the real CLI |
| D4 | Major | routes `/drafts/:id/suggest` | Any draft could be suggested again or many times at once, so each call started a paid run. | Fixed: only `pending` drafts run, one at a time per draft (`skipped`/`running` otherwise); tests for both |
| D5 | Minor | routes PATCH `/drafts/:id` | `tags` and `suggestStatus` are not checked on PATCH. | Open |
| D6 | Minor | suggest.ts | A late result after Keep or Discard is dropped without a message. A second client's edits can be overwritten. | Open |
| D7 | Minor | folderStore | Digest links are not checked against existing notes. A repeated URL makes a second draft. | Open |
| D8 | Minor | tests | No migration test for the new columns. No E2E test for the failed-suggestion message. | Open |

Meta-review: I confirmed each Major in the code before fixing it. The resolved earlier findings still hold.
