# Verify report: repo-qa, run 2026-12-06-run1

**TL;DR:** all three gates are green on commit 2a59e7d. CI passed, `npm run dev` started the app, and the smoke flow (follow, ask, refresh, unfollow) passed against it with real git and real Claude. Definition of done: waived by the user ("Waive it").

| Gate | Result | Evidence |
|---|---|---|
| CI on the pushed commit | Green | https://github.com/dakshinamurthy/Commonplace/actions/runs/47638212277 (2a59e7d) |
| App starts with the user's command | Green | `npm run dev` (user-given), ready on http://localhost:5174 in 663 ms; `launch.log` |
| Smoke flow | Green | `smoke.log` |

## Launch

- The command is `npm run dev`, as the user gave it. `COMMONPLACE_HOME` pointed at a temporary folder, so the user's own `~/.commonplace` was not touched.
- Port 5173 was already held by another process (PID 72512, not started here, left alone), so Vite picked 5174.
- The verify settings are not saved to `.sdlc/config.yaml`; that needs the user's OK.

## Smoke flow

These are HTTP calls with the headers a browser sends from the app's own page (`Origin`, `Sec-Fetch-Site: same-origin`). Without those headers the helper answered 403 `origin`, as T-009 intends.

| Step | User action | Check | Result |
|---|---|---|---|
| 1 | Open Repos | `GET /api/repos` is 200 `[]` | pass |
| 2 | Follow `sindresorhus/ky` | 202 `indexing`, then `ready` within 4 s | pass |
| 3 | Ask "How does ky retry a failed request?" | 200 with a summary and cited steps (`#fetch` → `#retry` → `#retryFromError`, defaults) | pass |
| 4 | Refresh | 202 `indexing` (113 files, 1,879 chunks), then `ready` within 4 s | pass |
| 5 | Unfollow | 200 | pass |
| 6 | Open Repos | 200 `[]`; the repo's folder is removed | pass |

## Findings

- **Low:** after Unfollow, the empty owner folder (`repos/sindresorhus/`) is left behind. The repo folder and its chunks are gone. This is cosmetic; the next Follow of that owner reuses the folder.

## Clean-up

The app (PID 74978) was stopped and port 5174 is free. The temporary home was removed.
