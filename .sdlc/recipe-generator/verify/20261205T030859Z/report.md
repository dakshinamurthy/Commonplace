# Verify: recipe-generator, run 20261205T030859Z

Commit verified: 67b4cc7 on recipe-generator-merge (local; 20 commits ahead of origin/feature/recipe-generator).

| Gate | Result | Evidence |
|------|--------|----------|
| 1. CI green on the pushed commit | Not run: not pushed | Pushing updates PR #30, which is your call. The last green CI is on 1d24444 (runs 47347916096 and 47347856871). Local equivalent on this commit: eslint, tsc -b, vitest 610/610, Playwright dev+preview 231/231 |
| 2. App starts with the user's command | Green | `npm run dev` ready in 378 ms; `/` and `/#/recipes` 200; `/api/recipes/*` 403 without the page's origin, 200 with it ([launch.txt](launch.txt)); store on a scratch DB ([store.txt](store.txt)) |
| 3. Smoke flow against the running app | Green | 8/8 steps with real Claude Code and Chrome ([smoke.md](smoke.md)) |

Verified locally. The build counts as verified once CI on the pushed commit is green.
