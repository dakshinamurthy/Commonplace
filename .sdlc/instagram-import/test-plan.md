# Saved on Instagram — Test Plan

## TL;DR

Risk sits in parsing an untrusted file, in dedup, and in keeping the category through edits. Unit tests cover the parser, zip reading, category helpers and the store's batch import. Five Playwright cases cover the flows. Everything uses fake data built in the tests; a fixture zip is generated with fflate's `zipSync`.

## Unit (vitest)

| ID | Covers | Case |
|----|--------|------|
| UT-01 | R-004, D-9 | `toDraft` builds the title "＠slowfoodsunday · reel · saved 4 Mar" (UTC) |
| UT-02 | R-005, R-006 | tags = author, collection, `category:Recipes`; no collection → `category:Uncategorised` |
| UT-03 | D-11, SC-002 | URL allow-list: http, other hosts, `/stories/`, `javascript:` rejected; `instagram.com/reel/X?igsh=1` normalised |
| UT-04 | D-10 | author and collection trimmed and capped |
| UT-05 | R-002 | `parseSaved` on both known shapes; unknown fields ignored; collections grouped |
| UT-06 | R-008 | `readExport` on a zip without saved_posts.json → error message names the file |
| UT-07 | SC-001 | `readExport` refuses an entry over 20 MB; `importInstagram` refuses more than 5,000 items |
| UT-08 | R-002 | `readExport` reads a bare `saved_posts.json` and a zip with nested paths |
| UT-09 | D-8 | `withoutCategory`, `keepCategory` (typed `category:x` dropped, original kept) |
| UT-10 | R-007, D-3 | store `importDrafts`: skips URLs in drafts and notes, collapses in-batch duplicates, returns counts |
| UT-11 | D-3 | route refuses more than 5,000 drafts and non-link or non-https drafts with 400 |
| UT-12 | D-5 | `draft.tags` round-trips; old rows read `[]` |

## E2E (Playwright, `e2e/instagram-import.spec.ts`)

| ID | Flow | Case |
|----|------|------|
| E2E-01 | F-1, F-6 | Import fake zip → toast counts → draft title, tags, "Category" line, caption hint |
| E2E-02 | F-2 | Import twice → "0 added, N already here" |
| E2E-03 | F-3 | Non-export zip → error text, Inbox unchanged |
| E2E-04 | F-6 | Keep an imported draft → note shows tags and Category; editing tags keeps it |
| E2E-05 | F-5 | Export with one bad URL → "1 not readable" |

F-4's 50 MB check is covered at the unit level, to avoid writing a 50 MB fixture.
