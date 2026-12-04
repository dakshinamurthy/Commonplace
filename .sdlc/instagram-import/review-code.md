# Code Review: Saved on Instagram

Branch `claude/instagram-import-ac6d02` (PR #19), commits `5bd3db6` (build) and `145803c` (security fixes), against merge base `c62804c`. Reviewed on Claude Sonnet 5.5; the code was written by Claude Opus 5.5. `models.review` isn't set in `.sdlc/config.yaml`; the user chose Sonnet 5.5 for this review.

## TL;DR

- **Verdict: Approve.** No Critical or Major findings. The one worth fixing before merge is **#2**: a collection whose name contains `:` (for example `Category:Foo`) produces a second `category:` tag, so the wrong category is shown and kept.
- **Counts:** Critical 0, Major 0, Minor 11, Nit 6.
- **Before the next phase:** fix #2 (a small code change plus a test) and correct the accepted-risk text in `security-review.md` (#1). The rest can follow.

## Verdict: Approve

## Summary

The import is small, well bounded and in the codebase's own patterns. Every untrusted string from the file renders as React text, links are rebuilt from an exact instagram.com allow-list, SQL is parameterised and the server assigns draft ids. All four security-review findings are fixed and tested. The gaps are in edge-case correctness (the `:` in collection names, exact-match dedupe), a few tests that check a helper instead of the real path, and documents that drifted from the build.

Verification: CI on PR #19 passed both checks at `145803c` (checked from the parent session on 2026-12-04). The build session reports lint, typecheck, 330 unit tests and the Instagram e2e tests passing after the security fixes. No `verify/` run report exists for this feature.

## Findings

| # | Severity | Stack | Category | File | Line | Finding | Suggestion |
|---|----------|-------|----------|------|------|---------|------------|
| 1 | Minor | frontend | Security, CWE-400 | `src/capture/instagram/readExport.ts` | 74–82 | F-1 caps memory, not CPU. A zip that declares a tiny size but holds a highly compressed stream is still inflated in full on the main thread. The reviewer measured about 2 s for a 1 MiB zip; a 50 MB file could block the user's own tab for far longer than the "a moment" that `security-review.md` accepts. Self-inflicted, no data loss. | Reject extreme compressed-to-declared ratios in `entryFilter`, or use fflate's streaming `Unzip` with a byte counter, or a worker. At least correct the accepted-risk text. |
| 2 | Minor | frontend | Correctness, CWE-116 | `src/capture/instagram/parseSaved.ts`, `src/notes/category.ts` | 41–44; 5–6, 14–16 | `collectionOf` strips control characters and commas but not `:`. A collection named `Category:Foo` yields tags `category:foo` and `category:category:foo`; `categoryOf` and `keepCategory` take the first, so the wrong category is shown and kept. It breaks the one-category rule (D-8), and the F-2 fix is incomplete here (`authorOf` does strip `:`). Untested. | Strip or replace `:` in `collectionOf`; add a SEC-02 case. |
| 3 | Minor | frontend ↔ server | Correctness (R-007) | `server/store/importDrafts.ts` | 15–17 | Dedupe is exact-match on the normalised link. A note or draft added earlier through + New › URL as `https://instagram.com/reel/X` (no `www`, no trailing slash) is imported again. R-007 says "any draft or note with that URL". | Normalise stored Instagram links when comparing, or narrow R-007 to exact matches. |
| 4 | Minor | frontend | Spec drift | `parseSaved.ts`, `parseSaved.test.ts`, `e2e/instagram-import.spec.ts` | 100–111; 14, 21; 38–39 | Tags and the category are lowercased, so the UI shows "Category: recipes" and `category:uncategorised`. R-005, R-006 and UT-02 say `Recipes` and `category:Uncategorised`. `tasks.md` records lowercasing only for tags (D-10), not for the displayed category. | Amend the spec and test plan, or title-case the category on display. |
| 5 | Minor | e2e | Test gap | `e2e/instagram-import.spec.ts` | — | Nothing asserts R-004 (no `/api/page-meta` request), R-002 (nothing carrying the file leaves the browser) or R-001's explanatory dialog text. | In E2E-01, record requests with `page.on('request')` and assert none go to `/api/page-meta` or carry the file; assert the how-to and "never uploaded" text. |
| 6 | Minor | frontend | Test quality | `src/capture/instagram/readExport.test.ts` | 50–57 | The first SEC-01 test calls the filter directly, and its last assertion passes only because the name is already taken, not because of the size check. No test pushes a real zip with two `saved_posts.json` copies through `unzipSync`. | Add a real two-copy zip (valid first, garbage or oversized second) and expect the first; use a fresh filter for the size case. |
| 7 | Minor | server | Test quality | `server/store/importDrafts.test.ts` | 41–49, 63–67 | UT-11 says the route refuses bad input with 400, but the test calls the validator only, and most error cases use bare `toThrow()`. | Assert `RequestError` with status 400 and the message; add one route test over HTTP. |
| 8 | Minor | server | Validation, CWE-20 | `server/store/importDrafts.ts` | 50–58 | The server checks only that the link starts with `https://`: no instagram.com host check or length cap, although ADR 0009 says it re-validates the shape. A bad `capturedAt` makes the timestamp cast throw a 500 instead of a 400. `id` is required, then ignored. | Check `capturedAt` parses, cap the URL length, drop `id` from `LinkDraft`. |
| 9 | Minor | frontend | Errors visible | `src/capture/instagram/readExport.ts` | 32–33, 77–80 | A malformed `saved_collections.json` is ignored silently, so every item becomes Uncategorised with no hint. The bare `catch` in `unzipWanted` turns any unzip error (encrypted, corrupt) into "isn't an export" with nothing logged. | Say in the summary that collections couldn't be read; log the unzip failure. |
| 10 | Minor | docs | Artifact drift | `test-plan.md`, `user-flows.md`, `technical-design.md` | — | The test plan has no SEC-01 to SEC-04 rows; `user-flows.md` still says there's no security review; the design says fflate `unzip` where the build uses `unzipSync`. | Add the SEC rows and update the stale lines. |
| 11 | Minor | docs | Architecture | `docs/architecture.md` | 50 | [META] The map's `draft` row now says "with the tags they arrived with", but the design's Architecture Changes didn't propose that edit or the new `draft.tags` column and `POST /drafts/import` route. The store-server row covers them in general terms. Rated Minor, not Major: nothing is missing from the map, only from the design's list. | Add the column and route to the design's Architecture Changes. |
| 12 | Nit | server | Performance | `server/store/importDrafts.ts` | 18–24 | Up to 5,000 sequential inserts in one transaction: bounded, but untimed. | None required. |
| 13 | Nit | frontend | Quality | `InstagramDialog.tsx`, `DraftReview.tsx`, `fakeExport.ts` | 64; 83 | `summaryOf` and `Category` are exported but unused elsewhere; the test fixture `fakeExport.ts` sits in production source; `fromInstagram` duplicates the host check in `parseSaved.ts`. | Drop the exports; move the fixture. |
| 14 | Nit | server | Readability | `server/store/importDrafts.ts` | 52–58 | `isLinkDraft` is at the complexity limit (about 10), a dense boolean chain. | Split into named checks before it grows. |
| 15 | Nit | frontend | Back-compat | `src/notes/category.ts`, `NoteAttributes.tsx` | — | An existing note with a hand-typed `category:x` tag now has it hidden from Tags and can't remove it, because `keepCategory` re-adds it. | Accept, or reserve the prefix for imported items only. |
| 16 | Nit | repo | Hygiene | `package-lock.json` | — | `engines.node` synced to `>=22.18.0`, matching `package.json` on the base. Harmless, unrelated. | None. |
| 17 | Nit | frontend | Readability | main import path | — | Seven file hops (NewMenu → InstagramDialog → importInstagram → notes/drafts → routes → importDrafts → draftsStore), one over the guide's six; every file is mapped. | None. |

### Severity Definitions
- **Critical**: Must fix before merging. Security issue, data loss risk, or broken functionality.
- **Major**: Should fix. Significant quality concern, missing test coverage, or performance risk.
- **Minor**: Nice to fix. Style issue, minor improvement, or documentation gap.
- **Nit**: Optional. Cosmetic or preference-based suggestion.

## Security-review findings

| ID | Severity | Addressed in code | Test |
|----|----------|-------------------|------|
| F-1 | Medium | Yes for memory: only the first `saved_posts.json` and `saved_collections.json` are unpacked, each ≤ 20 MB declared; a non-JSON `saved_posts.json` is "not an export". CPU time isn't bounded (#1). | `readExport.test.ts` SEC-01 ×3; the multi-copy path is tested through the filter only (#6) |
| F-2 | Low | Yes for authors and for commas and control characters in collections; `:` in collections isn't handled (#2) | `parseSaved.test.ts` SEC-02 ×2 |
| F-3 | Low | Yes: dates outside 2010–2100 are left out of the title | `parseSaved.test.ts` SEC-03 |
| F-4 | Low | Yes: server-assigned ids; title ≤ 200, ≤ 20 tags of ≤ 50 characters | `importDrafts.test.ts` SEC-04 ×2 |

No AI or LLM surface: Claude-suggested categories were deferred. The one new dependency, `fflate@0.8.2`, exists on npm, is pinned exactly, matches the registry's integrity hash, has no dependencies, and every function the code imports from it exists in that version.

## Coverage Assessment

### Requirements Coverage
| Requirement | Covered by Tests | Covered by Code | Gap |
|-------------|:----------------:|:---------------:|-----|
| R-001 | Yes | Yes | Dialog explanatory text not asserted (#5) |
| R-002 | Partly | Yes | "Nothing leaves the browser" not asserted (#5) |
| R-003 | Yes | Yes | — |
| R-004 | Partly | Yes | "No page-meta request" not asserted (#5) |
| R-005 | Yes | Yes | Lowercase vs spec (#4) |
| R-006 | Yes | Yes | `:` in collections (#2); lowercase (#4) |
| R-007 | Yes | Partly | Exact-match dedupe only (#3) |
| R-008 | Yes | Yes | — |
| R-009 | Yes (unit) | Yes | — |
| R-010 | Yes | Yes | Summary shown in the dialog instead of a toast (documented) |
| R-100 | Yes | Yes | — |

### Test Plan Coverage
| Test Case | Has Test | Test Passes | Notes |
|-----------|:--------:|:-----------:|-------|
| UT-01 to UT-04 | Yes | N/A | UT-02 expects lowercase (#4) |
| UT-05 | Partly | N/A | One export shape of the two |
| UT-06 to UT-10 | Yes | N/A | — |
| UT-11 | Partly | N/A | Validator only, no HTTP 400 (#7) |
| UT-12 | Yes | N/A | — |
| E2E-01 to E2E-05 | Yes | Yes (CI) | — |
| SEC-01 to SEC-04 | Yes | N/A | Not listed in `test-plan.md` (#10) |

"N/A" means not run in this review; CI passed on `145803c`.

## Architecture

New code uses only allowed dependencies (ui → capture → notes; store server uses nothing in `src/`). The capture row and the new "Instagram export file" boundary match the design, and ADR 0009 is added without contradicting or superseding an accepted ADR. One map edit wasn't in the design's list (#11).

## Verdict Rationale

No finding reaches Major: none breaks a security floor item, loses data or leaves a requirement unbuilt. The two closest calls were #1 (CPU exhaustion, but self-inflicted and bounded by the 50 MB cap) and #2 (a wrong category from a crafted or unusual collection name, but display-only and fixable in one line). Both stay Minor; #2 is the one to fix before merging.

## Hand-off to PR Plan

PR #19 is already open as one PR; no split is suggested.

### Suggested PR Groupings

| Suggested PR | Rationale | Files (representative) | Related Tasks | Notes for Reviewer |
|--------------|-----------|------------------------|---------------|--------------------|
| PR #19 as is, plus a follow-up commit for #2 | One small, self-contained feature | `src/capture/instagram/*`, `server/store/importDrafts.ts`, `src/ui/InstagramDialog.tsx` | T-001 to T-004 | Review the store change (`draft.tags` column) first. |

### Cross-PR Concerns

- **Migrations & data backfills**: `ALTER TABLE draft ADD COLUMN IF NOT EXISTS tags` defaults to `[]`; existing drafts read back with no tags.
- **API contracts**: `POST /api/store/drafts/import` is new; the browser and the server change together in this PR.
- **Feature-flag staging**: none; the feature isn't flagged.

### Files Out of Scope for PRs

- None. The `.sdlc/instagram-import/prototype/` files are throwaway but are documentation of the signed-off design, so keeping them is fine.
