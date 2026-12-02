# PR review: dakshinamurthy/Commonplace#1 at 7ce1d21

- **Verdict: Approve.** 0 Critical, 0 Major, 1 Minor, 2 Nit.
- **Scope:** delta `b82f8af..7ce1d21`, 3 files. Everything earlier was reviewed in `review-code.md`.
- **Reviewer:** Sonnet. The code was written by Opus.
- **CI:** both checks pass at `7ce1d21` (runs 46803729314 and 46803731960).
- **Not run by the reviewer:** Playwright, which the sandbox refused. The E2E-018 conclusions are reasoned from the code. The orchestrator's own run passed: 171 E2E tests here, and CI green.

## Findings

| ID | Sev | Where | Finding | Fix |
|----|-----|-------|---------|-----|
| D-1 | Minor | `README.md:19` | It says "Node 22 or later". Vite 8 and plugin-react declare `^20.19.0 \|\| >=22.12.0`, so Node 22.0 to 22.11 fails. | Write "Node 20.19+ or 22.12+". Add `engines` and `.nvmrc`. |
| D-2 | Nit | `e2e/hostile-content.spec.ts:125` | `getByRole('list', { name: 'URLs' })` matches a substring, so a future "Saved URLs" list would break it. | Add `exact: true`. |
| D-3 | Nit | `README.md:47` | The CSP header is a hand copy of `vite.config.ts`. It matches today, but nothing checks it. | Add a Vitest case comparing the README block with `CSP_HEADER`. |

## Files

- `README.md`: Approve. It resolves M-1 from `review-code.md`. Every other claim was checked against `package.json`, CI, `vite.config.ts` and the source.
- `e2e/hostile-content.spec.ts`: Approve. The check is scoped to the note's URL list and no longer depends on OCR. It still fails if a `javascript:` URL is saved, whether it replaces the list or is appended.
- `src/ui/notes/NoteView.tsx`: Approve. It adds one `aria-label` and changes no behaviour. No other list is named "URLs".

## Carried forward from `review-code.md`

Still open: M-2 to M-16 and N-1 to N-8. That report's TL;DR says "15 Minor", but its table has 16.
