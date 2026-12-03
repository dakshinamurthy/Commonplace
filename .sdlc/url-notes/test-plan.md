# URL Notes - Test Plan

> Inputs: [feature-spec.md](feature-spec.md), [technical-design.md](technical-design.md), [user-flows.md](user-flows.md). Security is deferred; its cases are added if it runs.

## TL;DR

- **24 cases:** 14 unit/server (TC-), 10 end-to-end (E2E-). Every P0 and P1 requirement has at least one automated case; none is manual.
- E2E runs on the `dev` and `preview` projects with `/api/page-meta` stubbed by Playwright's `page.route`, so tests never reach the internet. The demo case runs on `demo`.
- The endpoint is tested with a stubbed `fetch`; nothing in the suite makes a real network call.

## Test Cases (unit and server)

| ID | P | Req | Input / unit / expected |
|----|---|-----|-------------------------|
| TC-001 | P0 | R-006 | Draft and note records without `source` / `sourceOf` / read as `'screenshot'` |
| TC-002 | P0 | R-006 | Link draft with no attachment / `saveDraft`, `keepDraft` / note saved with `source: 'link'`, no attachment read |
| TC-003 | P0 | R-006 | Link note and link draft / `deleteNote`, `discardDraft` / record gone; no attachment delete attempted |
| TC-004 | P0 | R-004 | HTML heads: `og:title` + `<title>`; `<title>` only; entities `&amp;`; tags inside title; none / head parser / `og:title` wins; decoded plain text; `""` |
| TC-005 | P1 | R-012 | `youtu.be/x`, `youtube.com/watch?v=x` with stubbed oEmbed / handler / title, summary "by <author>" |
| TC-006 | P0 | R-004, D-9 | `?url=http://a.b/c`, `?url=nope`, missing `url` / handler / 400 `https-only` |
| TC-007 | P0 | R-005 | Stubbed fetch: network error, 404, `image/png`, no title / handler / 502 `unreadable` |
| TC-008 | P0 | R-004 | Stubbed 200 page / handler / 200 `{title, summary}` |
| TC-009 | P0 | R-005 | Endpoint 404 (no endpoint), 400, 502, thrown fetch / `fetchPageMeta` / `{ ok: false }`, nothing logged but a static message |
| TC-010 | P0 | R-003 | `https://github.com/a/b`, `http://a.b/c`, `https://x.com`, `nope` / `addLink` / draft; draft (no fetch); home-page message; not-a-link message |
| TC-011 | P0 | R-004, R-005 | `addLink` with stubbed `fetchPageMeta` ok / failed; draft discarded before the answer / title+text written, `fetchStatus: 'done'`; `fetchStatus: 'failed'`; nothing written to a discarded draft |
| TC-012 | P0 | R-010 | A link note / `buildExport` / front matter `source: link`, `url:`; body starts with the link; no `attachments/` entry |
| TC-013 | P1 | R-011 | Saved note with `https://github.com/a/b`; drafts with the same, a normalised variant, a different link / `isDuplicateLink` / match, match, no match |
| TC-014 | P0 | R-007 | Edited address `https://ok.example/x`, `javascript:x`, `nope` / link edit through `updateNote` / saved; refused with the URL message |

## E2E Cases

| ID | P | Req / flow | Steps / expected |
|----|---|-----------|------------------|
| E2E-001 | P0 | R-001 / UF-001 | Open + New on Inbox and Notes: menu shows Upload and URL; Escape and an outside click close it |
| E2E-002 | P0 | R-003, R-004, R-006 / UF-002 | URL › `https://example.com/post` (stub 200) › Add: draft shows the fetched title and text › Keep: note in Notes marked as a link, link card shown, found by search on its title; survives reload |
| E2E-003 | P0 | R-002 / UF-003 | Upload › choose a PNG › Upload: screenshot draft with OCR as today; Upload disabled before a file; Cancel adds nothing |
| E2E-004 | P0 | R-005 / UF-006 | URL with stub 502, and an http link: "Couldn't get this page's title. Type it yourself."; typing a title and Keep works |
| E2E-005 | P0 | R-003, R-002 / UF-007 | URL dialog: `nope`, `https://x.com` show their messages and the dialog stays open; Upload dialog: a dropped link shows its message |
| E2E-006 | P0 | R-007 / UF-004 | Note with two links: pencil edits one (Save), refuses `javascript:x`, Escape cancels; bin removes the other; all survive reload; same on a screenshot draft before Keep |
| E2E-007 | P0 | R-008 / UF-005 | Note title row has icon buttons named "Edit note" and "Delete note"; Delete asks, Cancel keeps, Yes deletes |
| E2E-008 | P0 | R-009 | The notice reads the R-009 wording; the draft shows "Title and summary come from the page itself." |
| E2E-009 | P1 | R-011 / UF-008 | A note with a link; a URL draft for the same link shows "You may already have this: <title>"; Keep still works |
| E2E-011 | P0 | R-013 | Three drafts show as three cards with kind, title and site; clicking one splits the screen with its review and marks it; another card switches; ✕ and Escape return to the grid; Keep removes the card |
| E2E-010 | P0 | D-6 | Demo build: URL › Add opens a draft with the R-005 message; Upload stays disabled |

Existing suites stay green: hostile-content (fetched title rendered as text is added to E2E-018's sweep by T-007), headers (CSP unchanged), and the delete and URL tests from `feature/delete-and-urls`.

## Traceability

| Requirement | Cases |
|-------------|-------|
| R-001 | E2E-001 |
| R-002 | E2E-003, E2E-005 |
| R-003 | TC-010, E2E-002, E2E-005 |
| R-004 | TC-004, TC-006, TC-008, TC-011, E2E-002 |
| R-005 | TC-007, TC-009, TC-011, E2E-004 |
| R-006 | TC-001, TC-002, TC-003, E2E-002 |
| R-007 | TC-014, E2E-006 |
| R-008 | E2E-007 |
| R-009 | E2E-008 |
| R-010 | TC-012 |
| R-011 | TC-013, E2E-009 |
| R-012 | TC-005 |
| R-013 | E2E-011 |

## Coverage Gaps

- Real sites are never fetched in tests; fetch success on real links is measured by the pilot metric (spec §6), not the suite.
- Security cases are pending the deferred security review.
