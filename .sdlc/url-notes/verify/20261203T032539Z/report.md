# Verify: url-notes, run 20261203T032539Z

Definition of done (user, "Same as build DoD"): the app is up and running; all tests pass; confirmed with real values.

| Gate | Result | Evidence |
|------|--------|----------|
| 1. CI green on the pushed commit | **Not run yet** | Needs a push, which only the user approves. Local equivalents green: lint, typecheck, 323 unit, 163 E2E (dev, preview, demo). |
| 2. App starts with the user's command | Green | `npm run dev` started fresh, ready in 608 ms; `/` 200, `/#/inbox` 200, `/api/page-meta?url=nope` 400 ([launch.txt](launch.txt)) |
| 3. Smoke flow against the running app | Green after one fix | Stubbed: 28/28 ([smoke-stubbed.txt](smoke-stubbed.txt)). Real walk below. |

## Real smoke walk (live network, through the app's own UI)

| Flow | Result |
|------|--------|
| UF-002 URL › fetched draft › Keep | MDN CORS link filled "Cross-Origin Resource Sharing (CORS) - HTTP \| MDN"; kept as a link note, link card, no image |
| UF-008 same link again | "You may already have this: Cross-Origin Resource Sharing (CORS) - HTTP \| MDN" |
| UF-006 http link | "Couldn't get this page's title. Type it yourself." |
| R-012 YouTube | youtu.be/jNQXAC9IVRw filled "Me at the zoo" / "by jawed" |
| UF-004 link card edit | `javascript:alert(1)` refused; edit to `…/CORS#preflight` saved and survived a reload |
| UF-003 Upload a real screenshot | dropped, Upload, opened in the split with OCR text and link cards |
| R-013 grid and split | card opens split and is marked; Escape returns to grid |
| UF-005 delete note by icon | confirm, deleted; the user's two notes untouched; no drafts left |

No console errors in any step.

## Found and fixed

The screenshot's link wrapped as `https://example.com/blog/` + `agent-loops`, and the joiner kept only the first half: it joined a next line only when it held a `/` or digits, and only after a `/`. Fixed: it now also joins after `? = & # -`, and a next line that is one run of address characters with `- _ . = & %` in it. Plain words are still never joined. Three tests added (red first); rerun on the same real screenshot gives `https://example.com/blog/agent-loops`.
