# Fix pr1-review: the three items from the PR #1 delta review

Source: `review-pr-1-7ce1d21.md`, findings D-1, D-2 and D-3. Fixed with `bob-fix`.

## Items

| ID | Expected | Actual | Cause (kind) |
|----|----------|--------|--------------|
| D-1 | The README states the Node versions that run the app. Vite 8 declares `^20.19.0 \|\| >=22.12.0`. | `README.md:19` said "Node 22 or later", and there was no `engines` field. | The README line was written from CI's Node version (code) |
| D-2 | E2E-018 finds the note's URL list by its exact name, like `capture-to-search.spec.ts:24`. | `getByRole('list', { name: 'URLs' })` matches a substring. | No `exact: true` (test) |
| D-3 | The README's deploy headers equal the headers the served build sends (security M-2). | They were a hand copy, and no test checked them. | No guard (test) |

## Code map

- **Owners:**
  - `README.md` is documentation.
  - `e2e/headers.spec.ts` is E2E-019. It checks preview's real response headers, which `vite.config.ts` `SECURITY_HEADERS` define.
  - `e2e/hostile-content.spec.ts` is E2E-018.
- **Patterns followed:**
  - Header checks read the live response with `request.get('/')`. They don't import `vite.config.ts`, which exports no constants.
  - List lookups use role, name and `exact: true`.
  - Each new check carries a comment saying why it exists.
- **Rules:**
  - ESLint limits.
  - `templates/readable-code.md`.
  - The repo has no `CLAUDE.md`, `AGENTS.md` or `CODING_STANDARDS.md`.
- **Callers and guards:**
  - The README header block is read only by the new test.
  - `engines` affects `npm ci` and `npm install`, and `npm ci` was re-run.
  - `NoteView.tsx` is unchanged.

## Red and green

- **D-3:** the README CSP was changed to `default-src 'none'`. The new test failed, with Expected (served) and Received (README) shown. With the README restored, it passed.
- **D-2:** the list was renamed to "Saved URLs". E2E-018 failed on `toHaveCount`; without `exact`, it would have matched. With the name restored, it passed.
- **D-1:** a documentation line with no test. Evidence: `node_modules/vite/package.json` declares `engines.node` as `^20.19.0 || >=22.12.0`. `package.json` now declares the same range, and `.nvmrc` holds `22`, matching CI.

## Checks, before and after

| Check | Before | After |
|-------|--------|-------|
| npm ci | pass | pass |
| lint | pass | pass |
| typecheck | pass | pass |
| unit (Vitest) | 35 files, 432 passed | 35 files, 432 passed |
| npm audit | 0 vulnerabilities | 0 vulnerabilities |
| Playwright, all projects | 171 passed | 172 passed (+1: the README headers test) |
| Changed specs, 3 runs | — | 8 passed in all three runs |

No new failures, and no test that passed before fails now.
