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
