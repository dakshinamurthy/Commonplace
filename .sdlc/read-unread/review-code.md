# Review: read/unread (feature/read-unread), before the PR

**TL;DR — Approve after fixes.** Reviewed before opening a PR, on the branch rebased onto main (1eabe77). The review found no tests for the feature, an unproven migration and a mark-read race; all three are fixed, with tests. Five minor findings stay open.

- Scope: `origin/main...HEAD` (read/unread commits only).
- Review model: Sonnet (code) + Opus (meta-review, fixes).

## Findings

| # | Severity | Where | Finding | Status |
|---|----------|-------|---------|--------|
| 1 | Major | tests | No tests for the read flag, its routes, the You list or the DoD. | Fixed: `server/store/read.test.ts` (5), `src/ui/you/youItems.test.ts` (6), `e2e/read-unread.spec.ts` |
| 2 | Major | schema.ts:62-63 | Migration unproven; a NULL flag would read as unread and break DoD-6. | Fixed: tested on a real DuckDB file made with the old schema; old notes and drafts read as read |
| 3 | Major | NoteView.tsx | Note shown read before the store had it; a save in between could flip it back; Mark unread could race the open-time mark. | Fixed: shown read only once the store confirms; applied to the current state; Mark unread offered only after |
| 4 | Minor | NoteView.tsx changeRead | A failed list refresh reported as a failed mark. | Fixed: refresh failure is logged only |
| 5 | Minor | routes.ts PUT /notes/:id | Edits could set `read` (mass assignment). | Fixed: only title, text, tags and urls pass |
| 6 | Minor | App.tsx useUnreadCount | Drafts and notes loaded twice per change. | Open |
| 7 | Minor | ReadToggle, YouList | No live announcement on toggle; `aria-current` on a draft row is a styling cue only. | Open |
| 8 | Minor | app.css | 857 lines, over the 300 limit, no `limit:` reason; grew by 108. | Open |
| 9 | Minor | comments | "Inbox" and "Notes tab" still named in useDrafts, useDraftForm, noteSearch, drafts. | Open |
| 10 | Minor | routes.test.ts | `#/inbox/extra` case replaced, not kept. | Open |

## Meta-review
Finding 2 checked by test, not by reading: the migration holds. Finding 3 confirmed in the code. DoD-1 is shown at the store: in the browser, opening an item reads it, so a draft the user adds is read as it opens for review.
