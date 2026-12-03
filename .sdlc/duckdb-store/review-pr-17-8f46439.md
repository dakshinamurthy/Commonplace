# Review: PR #17 (DuckDB store) at 8f46439

**TL;DR — Approve** (was Block, then Request Changes). The user overrode the storage decision (ADR 0008), and the three major findings are fixed at the user's direction: Delete all removes the browser copy too, a failed import is raised and shown, and the server has tests of its own. Five minor findings stay open.

- Scope: full (`origin/main...8f46439`, 77 files); no earlier review.
- CI: green on 8f46439 (check ×2).
- Review model: Sonnet (code) + Opus (architecture check, meta-review). `models.review` is unset in config.

## Findings

| # | Severity | Where | Finding |
|---|----------|-------|---------|
| 1 | Resolved (was Critical) | docs/adr/0001, 0003 | DuckDB server contradicts accepted ADRs "no server for data" and "IndexedDB is the only data store"; neither is superseded and no new ADR records the choice. | Resolved by ADR 0008 at the user's decision.
| 2 | Resolved (was Major) | docs/architecture.md:5,36,48-51 | Map still says everything lives in IndexedDB and there is no server. | Map updated.
| 3 | Resolved (was Major) | schema.ts:62, adminStore.ts:14, importFromBrowser.ts | Delete all empties `meta`, losing the import marker; the old IndexedDB copy is never removed, so the next load re-imports every deleted note. | Fixed: Delete all deletes the browser IndexedDB first (blocked → nothing deleted) and keeps the import marker.
| 4 | Resolved (was Major) | main.tsx:15-19, importFromBrowser.ts:17, adminStore.ts:34-44 | Import is one all-or-nothing POST; a body over 25 MB or a duplicate url/tag in one note rolls it back, and the failure is only logged — the user sees an empty app, and it retries silently every load. | Fixed: ImportFailedError is raised and the app shows "Your notes could not be moved" with Try again.
| 5 | Resolved (was Major) | server/store/ | No tests of the server's own: 403 on bad Host, JSON-only writes, body limit, rollback, import-once, Delete all vs import, missing-note results, attachments route. | Fixed: server/store/server.test.ts (10 tests) and src/notes/browserData.test.ts (3).
| 6 | Minor | routes.ts:26-37, draftsStore.ts:97 | No request validation; a PATCH can overwrite `id`/`source`/`attachmentId`. |
| 7 | Resolved (was Minor) | server.ts:19-27,43-50 | Bad JSON, oversize body, bad `%` escape return 500, not 400/413. | Fixed: 400 for bad JSON or escapes, 413 for oversize (checked from Content-Length first).
| 8 | Minor | server.ts:34, draftsStore.ts:51 | Attachment MIME served unvalidated on the app origin (CSP and nosniff limit it); allow-list image types. |
| 9 | Minor | database.ts:48-49 | A failing ROLLBACK hides the original error. |
| 10 | Minor | main.ts:17-21 | Shutdown exits without draining the queue or closing the DuckDB instance. |
| 11 | Minor | importFromBrowser.ts:15 | `indexedDB.databases()` is missing in Firefox < 126; the import never runs there. |

## Meta-review
Findings 3 and 5 checked against the code at 8f46439 and confirmed. Finding 1 raised to Critical per the review rule on contradicting an accepted ADR.

## Verification
CI green on the head. App launch and sample-data insert were shown earlier in the spike; no separate verify run is recorded.

## Fixes (at the user's direction)
The user said: "For Delete, remove any browser indexed data as well. For failed imports, you need to raise an exception and call it out. No silent failures. Add checks for the server as well."
Checks after the fixes: lint and typecheck clean; 272 unit tests; 89 E2E on preview, including the new import-failure test.
