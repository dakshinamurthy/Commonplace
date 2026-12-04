# Saved on Instagram — User Flows

## TL;DR

Six flows: F-1 first import (happy), F-2 re-import (edge), F-3 wrong file (error), F-4 too large (abuse/limit), F-5 some unreadable rows (edge), F-6 review and keep an imported draft. There's no security-review.md (the security phase wasn't run for this feature), so the abuse flows come from spec callouts SC-001 to SC-003.

## F-1 First import (R-001–R-006, R-010)

```mermaid
flowchart LR
  A[+ New › Saved on Instagram] --> B[Dialog: how to get the file]
  B --> C[Pick export.zip]
  C --> D[Read + parse in browser]
  D --> E[POST drafts/import]
  E --> F[Toast: 14 added, 0 already here; Inbox shows drafts]
  E -- store fails --> G[Dialog: Couldn't save the import. Nothing was added.]
```
Success: N unread link drafts with fallback titles, tags and a category. Failure: store error; nothing added.

## F-2 Re-import a newer export (R-007)

Pick a newer zip → only new links are added → toast "6 added, 14 already here". Items already kept as notes count as already here. Duplicates within one file collapse.

## F-3 Not an Instagram export (R-008)

Pick `holiday-photos.zip` (no `saved_posts.json`), or a JSON without `saved_saved_media`, or one with zero valid items → the dialog stays open with "This isn't an Instagram export. holiday-photos.zip has no saved_posts.json." → the user can pick again or Cancel. Nothing is added.

## F-4 Too large / zip bomb (R-009, SC-001)

A file over 50 MB is refused before it's read. A `saved_posts.json` over 20 MB decompressed is refused. More than 5,000 items are refused. Each case shows a message in the dialog, and nothing is added.

## F-5 Some unreadable rows (D-12, SC-002)

Rows with a non-instagram, non-https or odd-path URL are skipped → toast "12 added, 0 already here, 2 not readable". Overlong author or collection strings are truncated.

## F-6 Review an imported draft (R-006, R-100)

Open the draft → its title is "＠author · reel · saved 4 Mar", Tags shows the author and collection, "Category: Recipes" is shown read-only, and the hint says the caption isn't available → Keep → the note has the same tags plus the category. Editing the note's tags keeps the category, and typing `category:x` in Tags is ignored.
