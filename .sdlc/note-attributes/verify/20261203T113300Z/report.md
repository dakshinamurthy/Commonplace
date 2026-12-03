# Verify: note-attributes (0eacb8d, 2026-12-03)

TL;DR: all three gates green. CI run https://github.com/dakshinamurthy/Commonplace/actions/runs/47047793558 passed after the user said "Push it".

| Gate | Result | Evidence |
|------|--------|----------|
| CI on the pushed commit | green | GitHub Actions run 47047793558 on 0eacb8d (job `check`, 1m49s). Also locally: lint, typecheck green; 323 unit (32 files) passed; 171 Playwright E2E (dev, preview, demo) passed in 51 s |
| App starts | green | `npm run dev` (from .claude/launch.json) on http://localhost:5173, page served |
| Smoke | green | real link in the running app: + New › URL, https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS, Enter; draft filled "Cross-Origin Resource Sharing (CORS) - HTTP \| MDN"; Keep opened the note page with Title, Text, Tags, Links, Captured as attribute rows, each with an icon (Edit title/text/tags, Edit/Delete link, Add link, Delete note). Tags edited in place to "web, http"; after reload both stored. Note deleted afterwards via the confirm step. No console errors. Earlier the same session: the saved screenshot note "Colab G4 launcher" showed a 112x84 thumbnail that opens the original. |

Not covered: the demo build in a browser (covered by E2E-009/E2E-016 on the built file).
