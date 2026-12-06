# Verify report: pdf-ingest, run 20261206-1013

**TL;DR:** all three gates green. CI passed on the pushed commit dd5f213, the app started with the user's launch command, and the 6-step smoke flow passed against it with real Docling (offline) and real Claude.

| Gate | Result | Evidence |
|---|---|---|
| CI | green, 2 of 2 checks (4m57s, 4m19s) | https://github.com/dakshinamurthy/Commonplace/actions/runs/47609293784 and https://github.com/dakshinamurthy/Commonplace/actions/runs/47609295163 (PR #37, commit dd5f213) |
| Launch | up: store on http://127.0.0.1:5180 (data/verify.duckdb), app on http://localhost:5173 | `launch.log` |
| Smoke | pass, 1 test, 6 steps, 26.0 s | `smoke.txt`, `notes-after-smoke.json`; spec `e2e/smoke/pdf-ingest.spec.ts` |

- Launch command (the user's, from `.sdlc/config.yaml` verify.launch): `COMMONPLACE_DB=data/verify.duckdb npm run store & npm run dev`.
- Smoke steps (agreed with the user): open the app; upload survey.pdf and see it converting; 6 parts incl. "2 Methods › 2.2 Sampling" and the site table; ask "When were counts made?" and see Claude's labelled answer, "Sent N parts" and a cited part; ask "xyzzy" and see no-match with one store request; the notes list shows the PDF label.
- The smoke spec and its config are committed after dd5f213; they change no app code, so CI on dd5f213 covers the app that was run. The main suite ignores `e2e/smoke/`.
- Processes started for this run were stopped (ports 5173 and 5180 free afterwards).
- Not covered: a fresh clone's `npm run pdf:setup` (the existing .venv was used).
