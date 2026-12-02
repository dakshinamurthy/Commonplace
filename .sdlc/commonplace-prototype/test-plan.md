# Commonplace Prototype - Test Plan

> Follows `templates/doc-standard.md` in BoB: TL;DR first. Inputs: [feature-spec.md](feature-spec.md), [technical-design.md](technical-design.md), [security-review.md](security-review.md), [user-flows.md](user-flows.md). The 21 Playwright-ready E2E cases are in **Appendix A** at the end; skip it on a first read.

## TL;DR

- **What the tests prove:** a screenshot becomes a searchable, linkable, exportable note; findings get the right verdict from the runtime rules file; invalid rules and hostile input fail safely. The 32 P0 cases alone show the MVP works.
- **57 cases:** 32 P0, 18 P1, 7 P2 · 21 Playwright E2E, 32 Vitest (26 unit + 6 integration on `fake-indexeddb`), 4 manual · automation rate 93%.
- **Security first:** all 15 `TC-SEC-` cases from the security review are adopted as given; the 5 Medium findings (F-1, F-3, F-5, F-6, F-7) are P0.
- **E2E runs against the production build** (`vite build && vite preview`, `http://localhost:4173`), never the dev server, so CSP and header checks mean something (F-16, M-16). The demo case runs on `file://`.
- **Not tested:** everything deferred in spec §5 and R-200. P1 cases (R-100, R-101) are P2 priority and belong to optional tasks.

## Overview

| Field | Value |
|:------|:------|
| **Feature** | Commonplace prototype (MVP) |
| **Date** | 2026-12-01 |
| **Test Frameworks** | Vitest (unit + integration, `src/`), Playwright (`e2e/`); stack `frontend` only |
| **Total Test Cases** | 57 (42 `TC-`, 15 `TC-SEC-`) |
| **Records involved** | Creates, modifies and reads (drafts, notes, links, attachments in IndexedDB) |
| **AI-driven** | No: no golden data, no `TC-SEC-AI-` cases (security review: no LLM surface) |

## Test Summary

| Priority | Unit | Integration | E2E | Manual | Total |
|----------|------|-------------|-----|--------|-------|
| P0 - Smoke | 15 | 4 | 13 | 0 | 32 |
| P1 - Regression | 7 | 2 | 7 | 2 | 18 |
| P2 - Edge Case | 4 | 0 | 1 | 2 | 7 |
| **Total** | **26** | **6** | **21** | **4** | **57** |

All 57 cases are stack `frontend`; there is no cross-stack seam (no backend, D-1).

### Automation Summary

```mermaid
pie title Test cases by automation level
    "Playwright E2E" : 21
    "Unit / integration (Vitest)" : 32
    "Manual" : 4
```

*Caption: almost everything is automated; manual cases need human judgment or real third-party tools.*

| Automation Level | Count | % of Total | Framework / Tool |
|-----------------|-------|-----------|-----------------|
| Automated — Playwright | 21 | 36.8% | Playwright (`e2e/`, preview project) |
| Automated — Unit | 32 | 56.1% | Vitest (+ `fake-indexeddb` for integration) |
| Manual — Exploratory | 2 | 3.5% | Human tester |
| Manual — Cross-browser | 1 | 1.8% | Real Chrome, Edge, Firefox, Safari |
| Manual — External dependency | 1 | 1.8% | A Markdown viewer |
| **Total** | **57** | **100%** | |
| **Automation Rate** | | **93%** | 53 / 57 |

API, performance, accessibility and semi-automated: 0 (no server; no latency budget or a11y requirement in the MVP).

**Why each level:** Playwright for anything a user sees in the browser; Vitest unit for pure modules (`rules`, `related`, `export`, `capture` validation, `search`) per the design's Testing Approach; Vitest integration with `fake-indexeddb` for multi-store transactions in `notes`/`capture`; manual only where a human judgment or a third-party tool is the thing under test.

---

## Access & Content Policy Test Matrix

The feature stores records (drafts, notes, links, attachments) in one container: the browser's IndexedDB for the app origin.

- **Authorization by role:** not applicable. Single local user, no accounts or roles (spec §7c, security 4a/4b). The only isolation is the browser origin, covered by TC-SEC-011 (delete-all) and the dedicated-origin rule (M-11, deploy note).
- **Approval workflow:** the user's own Review inbox (draft → Keep/Discard) is the only approval: TC-001, TC-007, TC-018.

### Content Rules

| Rule | Pass case | Violation case |
|------|-----------|----------------|
| Upload: PNG/JPEG/WebP, ≤10 MB, ≤25 MP | TC-017, TC-001 | TC-010, TC-SEC-005 |
| Note field caps (M-12) | TC-021 | TC-SEC-012 |
| URLs http/https only (M-7) | TC-019 | TC-SEC-007 |
| Rules file grammar and caps (D-11, D-21, M-6) | TC-029 | TC-032, TC-013, TC-SEC-006 |
| Findings shape (enums, `mm:ss`) | TC-028 | TC-SEC-012 |

### Record and Container States

| State | Operation | Expected | Case |
|-------|-----------|----------|------|
| Draft `pending` (OCR running) | Discard / Delete all | No ghost draft afterwards | TC-SEC-010 |
| Draft `failed` / empty text | Keep | Allowed, "No text found" | TC-011, TC-020 |
| Note deleted or never existed | View `#/notes/:id` | "Note not found" | TC-SEC-015 |
| Container full (quota) | Keep | Draft kept in memory + message | TC-012, TC-022 |
| Container deleted (Delete all) | Any | Empty app; blocked path keeps data | TC-SEC-011 |
| Container in another tab (read-only to us) | Delete all | "Close other Commonplace tabs" | TC-SEC-011 |

---

## Test Cases

Given/When/Then is compressed into one cell to keep the plan readable. All rows are stack `frontend`. E2E rows point to their Appendix A case.

### E2E scenarios (outermost first)

| ID | Pri | Req | Flow | E2E | Given / When / Then |
|----|-----|-----|------|-----|---------------------|
| TC-001 | P0 | R-001, R-002, R-003, R-005, R-006 | UF-001 | E2E-001 | Empty app / upload `guide-agent.png`, Keep, reload, search `AGENT` / note found with image, text and link |
| TC-002 | P0 | R-004, R-005 | UF-002 | E2E-002 | A kept note / edit text and Save, reload / edit persists |
| TC-003 | P0 | R-007, R-008 | UF-003 | E2E-003 | Notes A, B share tag `ai-coding` / Add link, open B, then remove link / backlink appears, then both disappear |
| TC-004 | P0 | R-010 | UF-005 | E2E-004 | Two linked notes with images / Export / zip has 2 `.md`, front matter, `[Note B](note-b.md)`, `attachments/<uuid>.png` |
| TC-005 | P0 | R-011, R-012, R-013 | UF-006 | E2E-005 | A note, default rules / enter transcript findings 10:38–16:40 off-goal + unverified claim, Classify / "Skim · 10:38–16:40", goal and "transcript" named, claim listed separately |
| TC-006 | P0 | R-009 | UF-007 | E2E-006 | A kept note / review a draft with the same text / "You may already have this: <title>" link |
| TC-007 | P1 | R-003 | UF-008 | E2E-007 | A draft / Discard, reload / draft and image gone |
| TC-008 | P0 | R-014 | UF-009 | E2E-008 | Served rules / rules response changes between two Classify clicks; then load a custom file / second verdict uses new rules; custom banner shown |
| TC-009 | P0 | R-016 | UF-010 | E2E-009 | Demo HTML on `file://` / Classify; try upload / verdict from embedded rules; "Upload needs the served app" |
| TC-010 | P0 | R-001 | UF-011 | E2E-010 | Inbox / upload `.txt`, 12 MB PNG, 30000×30000 PNG header / R-001 message or 25 MP message; Inbox empty |
| TC-011 | P0 | R-002 | UF-012 | E2E-011 | Inbox / upload `blank.png` / "No text found"; Keep works |
| TC-012 | P1 | R-005 | UF-013 | E2E-012 | IndexedDB `put` forced to throw `QuotaExceededError` / Keep / storage-full message + Export; draft still shown |
| TC-013 | P0 | R-015 | UF-014 | E2E-013 | Rules with `Maybe` verdict on row 4 / Classify / exact R-015 message, no verdict |
| TC-014 | P1 | R-005 | UF-015 | E2E-014 | Fresh profile / open app / empty states and privacy notice |
| TC-015 | P0 | R-008 | UF-004 | E2E-015 | A linked to B / open Graph, click node B / note B opens |
| TC-016 | P2 | R-101 (P1) | UF-006 | E2E-021 | As TC-005 / Classify / "Matched rule row 3" |

### Integration (Vitest + `fake-indexeddb`)

| ID | Pri | Req | Flow | Given / When / Then |
|----|-----|-----|------|---------------------|
| TC-018 | P0 | R-003, R-005 | UF-001, UF-008 | A draft with blob / `keepDraft(edits)`; separately `discardDraft` / note has edited text, attachment id, `capturedAt`; draft gone; discard removes draft and blob in one transaction |
| TC-021 | P0 | R-004 | UF-002 | A note / `updateNote` then re-open DB / new values read back; `updatedAt` advanced |
| TC-022 | P1 | R-005 | UF-013 | `put` throws `QuotaExceededError` / `keepDraft` / typed `StorageFull` result, draft untouched in DB |
| TC-025 | P0 | R-008 | UF-003 | Link A→B / `backlinksOf(B)`; `removeLink` / returns A; then empty; no backlink stored (D-10) |
| TC-028 | P0 | R-011 | UF-006 | Valid findings / save on note, reload / round-trips; type guard accepts all enums and `mm:ss` |
| TC-SEC-010 | P1 | R-003 | UF-018 | See Security section |

### Unit (Vitest)

| ID | Pri | Req | Flow | Given / When / Then |
|----|-----|-----|------|---------------------|
| TC-017 | P0 | R-001 | UF-011 | Byte buffers / `validateUpload` / PNG, JPEG, WebP accepted; `.txt`, 10 MB + 1 byte, GIF rejected with the R-001 message; >25 MP header rejected |
| TC-019 | P0 | R-002 | UF-001 | OCR text with `https://example.com/guide`, `http://a.b`, `javascript:x`, `ftp://x` / `detectUrls` / only the two http(s) URLs |
| TC-020 | P1 | R-002 | UF-012 | Mock worker returns `""`, throws, or hangs / `runOcr` / draft `done`+empty, `failed`, `failed` after 60 s (fake timers) |
| TC-023 | P0 | R-006 | UF-002 | Notes with "Agent" in title, "agent" in text, tag `agents`, URL `…/agent` / `search('aGeNt')` / all found; ranked |
| TC-024 | P0 | R-007 | UF-003 | Pairs with 1 shared tag; 3 / 2 shared non-stop words / `relatedFor` / tag and 3-word pairs suggested with reasons "Shared tag: ai-coding", "Shared words: a, b, c"; 2-word pair not |
| TC-026 | P0 | R-009 | UF-007 | Word sets with Jaccard 0.60 and 0.59 / `findRepeated` / first flagged, second not |
| TC-027 | P0 | R-010 | UF-005 | Two notes, link A→B, one image / `buildExport` / paths `note-a.md`, `note-b.md`, `attachments/<uuid>.png`; front matter keys exactly `title, tags, captured, source`; link `[Note B](note-b.md)`; no `[[` |
| TC-029 | P0 | R-012 | UF-006 | Default rules + one findings fixture per verdict / `classify` / each of the 5 verdicts with its reason; first match wins when two rows match; only a title → "Not enough evidence"; guide + low value → "Go to the source" with the guide URL as a link segment |
| TC-030 | P0 | R-013 | UF-006 | Useful segment + claim `unverified` at 12:01 / `classify` + panel model / verdict unaffected by claim status; claims returned separately with status and timestamp |
| TC-031 | P0 | R-014 | UF-009 | Fetch mock / `loadRules` twice; with a custom file set / two fetches with `cache: 'no-store'`; custom file used and fetch skipped |
| TC-032 | P0 | R-015 | UF-014 | Unknown verdict row 4, malformed table, missing `always` row, unknown field / `parseRules` / `{ok:false,row,message}` with the expected text; never a fallback |
| TC-033 | P1 | R-015 | UF-006 | Rules fetch rejects or returns 404 / Classify / "Rules error: could not load the rules file", no verdict, static log message |
| TC-034 | P0 | R-016 | UF-010 | Output of `npm run build:demo` / inspect HTML / one file; default rules text embedded; separate DB name; upload control disabled |
| TC-035 | P1 | — (D-25, readable code) | — | ESLint config + fixtures / lint a 41-line function, 301-line file, depth 4, complexity 11, 5 params, `console.log` / each fails with its rule; CI workflow file runs lint, `tsc --noEmit`, Vitest, `npm audit --audit-level=high`, Playwright on preview |
| TC-036 | P2 | R-100 | UF-020 | Fake directory handle, fake timers / new valid file appears / draft within 10 s |
| TC-037 | P2 | R-100 | UF-020 | `window` without `showDirectoryPicker` / `supportsFolderWatch` / false → UI shows "Folder watch needs Chrome or Edge" |
| TC-038 | P2 | R-101 | UF-006 | Findings matching row 3 / `classify` / result has `matchedRow: 3` |

### Manual

| ID | Pri | Automation | Req | Given / When / Then | Why not automated |
|----|-----|-----------|-----|---------------------|-------------------|
| TC-039 | P2 | Manual — Exploratory | R-002 | 10 real dense screenshots / upload / text usable after light edits | OCR accuracy is a judgment, not a pass/fail |
| TC-040 | P2 | Manual — Exploratory | R-008 | 30+ linked notes; Cytoscape forced to fail via devtools / open Graph / layout readable; list view still works | Layout quality is visual; forcing a bundled library failure needs no product test hook |
| TC-041 | P1 | Manual — Cross-browser | R-001–R-016 | Latest Chrome, Edge, Firefox, Safari / run E2E-001, 005 by hand / same results | CI runs Chromium only |
| TC-042 | P1 | Manual — External dependency | R-010 | Exported zip / open in a common Markdown viewer / relative links and images resolve; no plugin code runs | Needs a third-party app |

### Security (adopted from `security-review.md` Hand-Off Notes, unchanged IDs)

| ID | Pri | Finding / ref | Level | Automation | Flow | Proves |
|----|-----|---------------|-------|-----------|------|--------|
| TC-SEC-001 | P0 | F-1, F-15 · CWE-693, A05 | Vitest on build output + Playwright check | Automated — Unit | UF-010, UF-015 | Served and demo CSP: no `unsafe-inline`/`unsafe-eval`; demo hashes match inline blocks; demo loads on `file://` with zero CSP violations; insecure context shows "Open over HTTPS or localhost" |
| TC-SEC-002 | P1 | F-2 · CWE-1021 | Playwright (preview) | Automated — Playwright (E2E-019) | UF-019 | `frame-ancestors 'none'`, `nosniff`, `no-referrer` headers present; framing refused |
| TC-SEC-003 | P0 | F-3 · CWE-116, CWE-94 | Vitest | Automated — Unit | UF-017 | Export escaping: fence, `<% %>`, `[[`, `<script>`, newline/`---` in title; only expected front-matter keys |
| TC-SEC-004 | P1 | F-4 · CWE-22 | Vitest | Automated — Unit | UF-005 | Filenames: `../x`, `a/b`, `CON`, `Note`/`note` clash, 300 chars, emoji, only dots; every path matches `^(attachments/)?[^/\\]+$` |
| TC-SEC-005 | P0 | F-5 · CWE-400 | Vitest | Automated — Unit | UF-011, UF-012 | Huge header rejected without decode; PNG-magic polyglot; WebP `RIFF` check; OCR 60 s timeout and 20-pending cap (mock worker) |
| TC-SEC-006 | P0 | F-6 · CWE-1321 | Vitest | Automated — Unit | UF-014, UF-009 | `__proto__` field, 501-char cell, 201 rows, 257 KB, unknown placeholder; custom-file banner |
| TC-SEC-007 | P0 | F-7 · CWE-79 | Vitest URL table + Playwright | Automated — Playwright (E2E-018) | UF-017 | `safeHttpUrl` table (`javascript:`, mixed case, control chars, `data:`, `vbscript:`, `//x`, `https://u:p@h`, malformed); `<img onerror>` in title, text, tag, claim, reason, graph label renders as text |
| TC-SEC-008 | P1 | F-8 · CWE-829 | Playwright (preview) | Automated — Playwright (E2E-020) | UF-001 | During upload + OCR every request is same-origin; zero CSP violations |
| TC-SEC-009 | P1 | F-9 · CWE-1357 | CI + Vitest | Automated — Unit | — | `SHA256SUMS` matches `public/ocr/`; `npm audit` clean; lockfile exact; `.npmrc` `save-exact`, `ignore-scripts`; `jszip` ≥3.10.1; package names verified on the registry (slopsquatting check) |
| TC-SEC-010 | P1 | F-10 · CWE-362 | Vitest (`fake-indexeddb`) | Automated — Unit (integration) | UF-018 | Discard and Delete all during OCR leave no draft; double Keep from two connections yields one note |
| TC-SEC-011 | P1 | F-11 · CWE-312 | Vitest + Playwright | Automated — Playwright (E2E-016) | UF-016 | Delete all empties every store, index, blob URL; blocked-by-other-tab path |
| TC-SEC-012 | P1 | F-12 · CWE-770 | Vitest | Automated — Unit | UF-002, UF-006 | Each M-12 cap rejects with its message |
| TC-SEC-013 | P2 | F-13 · CWE-400 (P1 feature) | Vitest, fake directory handle | Automated — Unit | UF-020 | Baseline, dedupe, 10-per-poll cap, partial-file skip, read-only mode |
| TC-SEC-014 | P1 | F-14 · CWE-532 | Vitest (console spy) | Automated — Unit | UF-012, UF-004 | Forced failures log only `err.name` + static text: no note text, URLs or file names |
| TC-SEC-015 | P1 | F-7 (routes) · CWE-79 | Playwright | Automated — Playwright (E2E-017) | UF-019 | `#/notes/<script>` and non-UUID ids show "Note not found", no DB call, no echo |
| TC-SEC-016 | P1 | F-3 (export body links) · CWE-79 | Vitest | Automated — unit | — | Exported body: `[x](javascript:alert(1))`, `<data:…>` and `` `= `` queries come out as plain text; `[ok](https://example.com)` is kept |

TC-SEC-010 is counted under Integration in the summary; the other eight Vitest `TC-SEC-` cases under Unit.

---

## Failure Category Coverage

| Category | Cases | Note |
|----------|-------|------|
| 5a Permission | — | Skipped: no auth, roles or accounts (D-1) |
| 5b Not found / gone | TC-SEC-015, TC-SEC-011 | Unknown note id; deleted container |
| 5c Validation | TC-010, TC-017, TC-032, TC-SEC-005, TC-SEC-006, TC-SEC-012 | |
| 5d Conflict / state | TC-SEC-010 | Two tabs, late OCR |
| 5e External service | TC-011, TC-020, TC-033, TC-040 | OCR worker, rules fetch, graph library (only "dependencies"; no network) |
| 5f Feature flags | — | Skipped: no flags (spec §7g) |
| 5g Rate limiting | — | Skipped: no endpoints; OCR queue cap covered in TC-SEC-005 |
| 5h Data integrity | TC-SEC-003, TC-SEC-004, TC-SEC-007, TC-SEC-012, TC-012 | Empty, max length, unicode/emoji, script tags, duplicate Keep |
| 5i Observability | — | Skipped: no events or metrics in the MVP; logging safety is TC-SEC-014 |
| 5j Security | TC-SEC-001…015 | Every finding F-1..F-16 covered; F-17 is process only (no test). AI/LLM01–10: N/A per security review (no AI surface) |
| 5j Reliability | TC-011, TC-020, TC-033, TC-040, TC-012 | Each dependency failure; no flags, no retries in design |
| 5j Performance | TC-SEC-005, TC-SEC-006, TC-SEC-012, TC-036 | MVP limits enforced; no load tests (design sets no latency budget) |
| 5k KB regressions | — | Skipped: no knowledge base configured |
| 5l Combinatorial | TC-029 | Dimensions are small (5 verdicts × first-match order); full set covered, no pairwise reduction |

---

## Traceability Matrix

### Requirement Coverage

| Requirement | Test Cases | Coverage |
|-------------|-----------|----------|
| R-001 | TC-001, TC-010, TC-017, TC-SEC-005 | Full |
| R-002 | TC-001, TC-011, TC-019, TC-020, TC-039, TC-SEC-007 | Full |
| R-003 | TC-001, TC-007, TC-018, TC-SEC-010 | Full |
| R-004 | TC-002, TC-021 | Full |
| R-005 | TC-001, TC-012, TC-014, TC-022, TC-SEC-011 | Full |
| R-006 | TC-001, TC-023 | Full |
| R-007 | TC-003, TC-024 | Full |
| R-008 | TC-003, TC-015, TC-025, TC-040 | Full |
| R-009 | TC-006, TC-026 | Full |
| R-010 | TC-004, TC-027, TC-042, TC-SEC-003, TC-SEC-004 | Full |
| R-011 | TC-005, TC-028, TC-SEC-012 | Full |
| R-012 | TC-005, TC-029 | Full |
| R-013 | TC-005, TC-030 | Full |
| R-014 | TC-008, TC-031 | Full |
| R-015 | TC-013, TC-032, TC-033, TC-SEC-006 | Full |
| R-016 | TC-009, TC-034, TC-SEC-001 | Full |
| R-100 (P1) | TC-036, TC-037, TC-SEC-013 | Full |
| R-101 (P1) | TC-016, TC-038 | Full |

### User Flow Coverage

| Flow | Test Cases | Flow | Test Cases |
|------|-----------|------|-----------|
| UF-001 | TC-001, TC-018, TC-019, TC-SEC-008 | UF-011 | TC-010, TC-017, TC-SEC-005 |
| UF-002 | TC-002, TC-021, TC-023, TC-SEC-012 | UF-012 | TC-011, TC-020 |
| UF-003 | TC-003, TC-024, TC-025 | UF-013 | TC-012, TC-022 |
| UF-004 | TC-015, TC-040 | UF-014 | TC-013, TC-032, TC-SEC-006 |
| UF-005 | TC-004, TC-027, TC-042, TC-SEC-004 | UF-015 | TC-014, TC-SEC-001 |
| UF-006 | TC-005, TC-016, TC-028, TC-029, TC-030, TC-033, TC-038 | UF-016 | TC-SEC-011 |
| UF-007 | TC-006, TC-026 | UF-017 | TC-SEC-003, TC-SEC-007 |
| UF-008 | TC-007, TC-018 | UF-018 | TC-SEC-010 |
| UF-009 | TC-008, TC-031 | UF-019 | TC-SEC-002, TC-SEC-015 |
| UF-010 | TC-009, TC-034, TC-SEC-001 | UF-020 | TC-036, TC-037, TC-SEC-013 |

Policy rule coverage is the Content Rules table above (pass and violation case for each rule).

## Automation Strategy

| Manual Category | Count | Automation Feasible? | ROI |
|----------------|-------|---------------------|-----|
| Exploratory | 2 | Partly: graph via Playwright screenshots later | Low for a prototype |
| Cross-browser | 1 | Yes: add `firefox`, `webkit` Playwright projects | High if the pilot uses Safari/Firefox |
| External dependency | 1 | Partly: assert link syntax (done in TC-027) | Low; the viewer is the thing being checked |

| Order | What | When |
|-------|------|------|
| 1 | P0 Playwright E2E + P0 Vitest | In each task, test first (implement phase) |
| 2 | P1 Vitest and security cases | In the same task as the behaviour |
| 3 | P2 / P1-feature cases | Only if the optional tasks run |
| 4 | Manual cases | Once, before the §6 pilot |

## Coverage Gaps

| Gap | Reason | Recommendation |
|-----|--------|----------------|
| No accessibility checks | Spec has no a11y requirement | Add `@axe-core/playwright` later if the pilot widens |
| No search latency budget | Design says "fast" without a number | Add one if the pilot finds search slow |
| 25 MP rejection wording | Spec gives only the R-001 text | Plan uses "Image is too large: max 25 megapixels" (user to check) |

---

## Appendix A: E2E Cases

Shared setup for every case unless stated: Playwright project `preview` (`webServer: npm run build && npx vite preview --port 4173 --strictPort`, `baseURL: http://localhost:4173`), Chromium, fresh browser context (empty IndexedDB). Fixtures live in `e2e/fixtures/`. OCR is the real bundled worker.

Fixtures: `guide-agent.png` (2 MB PNG, text "Agent guide https://example.com/guide"), `blank.png` (plain white 400×300), `big-12mb.png`, `not-image.txt`, `huge-dims.png` (valid PNG header declaring 30000×30000), `hostile.png` (text `javascript:alert(1)`), `rules-maybe.md` (row 4 verdict `Maybe`), `rules-custom-watch.md` (single `Watch | always | Custom says watch`), demo `dist-demo/commonplace-demo.html`.

### E2E-001: Upload, keep and find a screenshot
| Priority P0 | Preconditions: empty app at `/#/inbox` | Requirement R-001, R-002, R-003, R-005, R-006 | Flow UF-001 | TC-001 | Playwright file: pending |
|---|---|---|---|---|---|

**Objective:** the core capture-to-retrieval loop works end to end.

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Set file on upload input | `getByLabel('Upload screenshot')`, `guide-agent.png` | Draft card with image visible |
| 2 | Wait for OCR | timeout 60 s | Text contains "Agent guide"; link `https://example.com/guide` has `target=_blank`, `rel="noopener noreferrer"` |
| 3 | Fill title, tag; click Keep | title `Agent guide`, tag `ai-coding`; `getByRole('button',{name:'Keep'})` | URL matches `#/notes/[0-9a-f-]{36}` |
| 4 | Reload, go to Notes, search | `getByRole('searchbox')` fill `AGENT` | Result "Agent guide" visible; image shown on open |

**Postconditions:** one note, zero drafts.

### E2E-002: Edit a note and reload
| P0 | Pre: one note "Agent guide" created via UI upload of `guide-agent.png` + Keep | R-004, R-005 | UF-002 | TC-002 | pending |
|---|---|---|---|---|---|

**Objective:** note edits persist.

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Open note, edit text | `getByLabel('Text')` fill `Edited body` | — |
| 2 | Click Save, reload | `getByRole('button',{name:'Save'})` | Text field shows `Edited body` |

**Postconditions:** note text is `Edited body`.

### E2E-003: Link a related note and remove it
| P0 | Pre: notes "Note A" and "Note B" both tagged `ai-coding` (created via upload of `blank.png`, title and tag typed, Keep) | R-007, R-008 | UF-003 | TC-003 | pending |
|---|---|---|---|---|---|

**Objective:** suggestion → link → backlink → removal clears both.

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Open Note A | — | "Note B" suggested with "Shared tag: ai-coding" |
| 2 | Click Add link | `getByRole('button',{name:'Add link'})` | Links list shows Note B |
| 3 | Open Note B | — | Backlinks list shows Note A |
| 4 | Open Note A, remove link; open Note B | `getByRole('button',{name:'Remove link'})` | Note B shows no backlink |

**Postconditions:** no links.

### E2E-004: Export a Markdown zip
| P0 | Pre: Note A (with `guide-agent.png`) linked to Note B, as in E2E-003 steps 1–2 | R-010 | UF-005 | TC-004 | pending |
|---|---|---|---|---|---|

**Objective:** the zip has the agreed structure with standard relative links.

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Click Export, await `download` | `getByRole('button',{name:'Export'})` | File `commonplace-export.zip` |
| 2 | Unzip in the test (JSZip) | — | Entries `note-a.md`, `note-b.md`, one `attachments/<uuid>.png` |
| 3 | Read `note-a.md` | — | Front matter has `title: "Note A"`, `tags`, `captured`, `source`; body has `[Note B](note-b.md)` and `![](attachments/<uuid>.png)`; no `[[` |

**Postconditions:** app data unchanged.

### E2E-005: Classify findings as Skim
| P0 | Pre: one note open; default served rules | R-011, R-012, R-013 | UF-006 | TC-005 | pending |
|---|---|---|---|---|---|

**Objective:** findings give the right verdict and a separate claim list.

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Open Worth watching? | `getByRole('button',{name:'Worth watching?'})` | Form and "Based on your findings" label |
| 2 | Fill findings | goal `learn agent loops`; reviewed `transcript`; segment `10:38`–`16:40`; off-goal checked; claim `10x faster`, `12:01`, `unverified` | — |
| 3 | Click Classify | — | Verdict `Skim · 10:38–16:40`; reason contains `learn agent loops` and `transcript` |
| 4 | Read claim list | — | Row `10x faster · 12:01 · unverified`, outside the verdict box |

**Postconditions:** findings saved on the note.

### E2E-006: Repeated idea hint
| P0 | Pre: note "Agent guide" kept from `guide-agent.png` | R-009 | UF-007 | TC-006 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Upload `guide-agent.png` again; wait for OCR | — | "You may already have this: Agent guide" link |
| 2 | Click the link | — | URL is the existing note; Inbox still has the draft |

**Objective / Postconditions:** the hint points to the existing note; one note, one draft.

### E2E-007: Discard a draft
| P1 | Pre: one draft from `blank.png` | R-003 | UF-008 | TC-007 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Click Discard; reload | `getByRole('button',{name:'Discard'})` | "No notes yet — upload a screenshot"; IndexedDB `drafts` and `attachments` counts 0 (via `page.evaluate`) |

**Objective / Postconditions:** draft and image removed.

### E2E-008: Rules change without a rebuild; custom file
| P0 | Pre: note with E2E-005 findings | R-014 | UF-009 | TC-008 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Classify | default rules | `Skim · 10:38–16:40` |
| 2 | `page.route('**/rules/viewing-rules.md')` to serve `rules-custom-watch.md`; Classify | — | `Watch`, reason `Custom says watch` |
| 3 | Unroute; load file via `getByLabel('Load rules file')` | `rules-custom-watch.md` | Banner "Using custom rules from rules-custom-watch.md (this tab only)"; Classify gives `Watch` |
| 4 | Reload; Classify | — | Banner gone; `Skim · 10:38–16:40` |

**Objective / Postconditions:** rules read fresh each click; custom file is per tab.

### E2E-009: Standalone demo on file://
| P0 | Pre: `npm run build:demo`; open `file://<abs>/dist-demo/commonplace-demo.html` (project `demo`, no webServer) | R-016 | UF-010 | TC-009 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Load page; collect `securitypolicyviolation` events | — | Demo banner visible; 0 violations |
| 2 | Try upload | `guide-agent.png` | "Upload needs the served app"; no draft |
| 3 | Create a demo note by title, open Worth watching?, enter reviewed `metadata`, Classify | — | `Not enough evidence` |
| 4 | Load `rules-custom-watch.md`; Classify | — | `Watch` |

**Objective / Postconditions:** embedded rules classify without a server.

### E2E-010: Rejected uploads
| P0 | Pre: empty Inbox | R-001 | UF-011 | TC-010 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Upload | `not-image.txt` | "File must be a PNG, JPEG or WebP under 10 MB" |
| 2 | Upload | `big-12mb.png` | Same message |
| 3 | Upload | `huge-dims.png` | "Image is too large: max 25 megapixels" |
| 4 | Count drafts/attachments | `page.evaluate` | 0 and 0 |

**Objective / Postconditions:** nothing stored.

### E2E-011: No text found
| P0 | Pre: empty Inbox | R-002 | UF-012 | TC-011 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Upload, wait for OCR | `blank.png` | "No text found" |
| 2 | Title `Blank`, Keep | — | Note "Blank" opens with image |

### E2E-012: Storage full keeps the draft
| P1 | Pre: `page.addInitScript` wraps `IDBObjectStore.prototype.put` to throw `new DOMException('full','QuotaExceededError')` when `window.__quota === true`; one draft from `blank.png`; then `window.__quota = true` | R-005 | UF-013 | TC-012 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Title `Kept`, click Keep | — | "Browser storage is full — export and remove notes" and an Export button |
| 2 | Check draft | — | Draft card and title `Kept` still on screen |

### E2E-013: Invalid rules error
| P0 | Pre: note with E2E-005 findings; `page.route` serves `rules-maybe.md` | R-015 | UF-014 | TC-013 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Classify | — | "Rules error, row 4: unknown verdict "Maybe" (expected one of: Not enough evidence, Go to the source, Skim, Watch, Skip)" |
| 2 | Check verdict area | — | No verdict shown (not the earlier one either) |

### E2E-014: First-use empty states
| P1 | Pre: fresh context | R-005 | UF-015 | TC-014 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Go to `/` | — | Redirect to `#/inbox`; "No notes yet — upload a screenshot" |
| 2 | Read notice | — | Contains "Data lives only in this browser" and "anyone using this browser profile can read your notes" |
| 3 | Open `#/notes`, `#/graph` | — | Each shows its empty state, no errors in console |

### E2E-015: Graph opens a note
| P0 | Pre: Note A linked to Note B (E2E-003 steps 1–2) | R-008 | UF-004 | TC-015 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Go to `#/graph` | — | Canvas visible; `window.__cy` not used — read node count from the accessible list "2 notes, 1 link" |
| 2 | Click node B (via the graph's accessible node list button `Note B`) | — | URL is `#/notes/<B id>` |

### E2E-016: Delete all data (TC-SEC-011)
| P1 | Pre: one note with image | R-005 | UF-016 | TC-SEC-011 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Hold a stale IndexedDB connection in a second page that ignores versionchange (a normal second app tab closes itself and does not block) | — | "Close other Commonplace tabs" shown; nothing deleted yet |
| 2 | Close page 2; Delete all data → Confirm | — | Reload to empty Inbox; `indexedDB.databases()` has no Commonplace DB |

### E2E-017: Crafted route (TC-SEC-015)
| P1 | Pre: empty app | — | UF-019 | TC-SEC-015 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Go to | `/#/notes/%3Cscript%3Ealert(1)%3C%2Fscript%3E` | "Note not found"; page text does not contain `<script>`; no dialog |
| 2 | Go to | `/#/notes/123` | "Note not found" |

### E2E-018: Hostile text renders as text (TC-SEC-007)
| P0 | Pre: register `page.on('dialog')` to fail the test | — | UF-017 | TC-SEC-007 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Upload `hostile.png`, wait OCR | — | `javascript:alert(1)` visible as text; no `a[href^="javascript"]` |
| 2 | Title/tag/claim/goal = `<img src=x onerror=alert(1)>`; Keep; classify; open Graph | — | Literal text visible in each place; no `img[src="x"]` in DOM; no dialog |
| 3 | Edit note URL field | `javascript:alert(1)` | Field error; not saved |

### E2E-019: Headers and framing (TC-SEC-002)
| P1 | Pre: preview server | — | UF-019 | TC-SEC-002 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | `request.get('/')` | — | Headers `content-security-policy` includes `frame-ancestors 'none'`; `x-content-type-options: nosniff`; `referrer-policy: no-referrer` |
| 2 | `page.setContent('<iframe src="http://localhost:4173/">')` | — | Frame has no app content ("Inbox" not found in frame) |

### E2E-020: Same-origin only during OCR (TC-SEC-008)
| P1 | Pre: record `page.on('request')` and `securitypolicyviolation` | — | UF-001 | TC-SEC-008 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Upload `guide-agent.png`, wait OCR | — | Every request URL starts with `http://localhost:4173/`; 0 violations |

### E2E-021: Matched rule row (P1, optional)
| P2 | Pre: as E2E-005 | R-101 | UF-006 | TC-016 | pending |
|---|---|---|---|---|---|

| # | Action | Test data | Expected result |
|---|--------|-----------|-----------------|
| 1 | Classify | E2E-005 findings | "Matched rule row 3" under the reason |

---

## E2E Case Registry

| E2E ID | Title | Priority | User flow | Task | Playwright file | Issue |
|--------|-------|----------|-----------|------|-----------------|-------|
| E2E-001 | Upload, keep and find a screenshot | P0 | UF-001 | T-006 | done | `e2e/capture-to-search.spec.ts` (OCR steps also in `e2e/ocr.spec.ts`) |
| E2E-002 | Edit a note and reload | P0 | UF-002 | T-004 | done | `e2e/edit-note.spec.ts` |
| E2E-003 | Link a related note and remove it | P0 | UF-003 | T-007 | done | `e2e/links.spec.ts` |
| E2E-004 | Export a Markdown zip | P0 | UF-005 | T-010 | done | `e2e/export.spec.ts` |
| E2E-005 | Classify findings as Skim | P0 | UF-006 | T-011 | done | `e2e/classify.spec.ts` |
| E2E-006 | Repeated idea hint | P0 | UF-007 | T-009 | done | `e2e/repeated.spec.ts` |
| E2E-007 | Discard a draft | P1 | UF-008 | T-002 | pending | — |
| E2E-008 | Rules change without a rebuild; custom file | P0 | UF-009 | T-012 | done | `e2e/rules-runtime.spec.ts` |
| E2E-009 | Standalone demo on file:// | P0 | UF-010 | T-013 | done | `e2e/demo.spec.ts` (+ `e2e/demo.setup.ts`, project `demo`) |
| E2E-010 | Rejected uploads | P0 | UF-011 | T-002 | pending | — |
| E2E-011 | No text found | P0 | UF-012 | T-003 | pending | — |
| E2E-012 | Storage full keeps the draft | P1 | UF-013 | T-005 | done | `e2e/storage-full.spec.ts` |
| E2E-013 | Invalid rules error | P0 | UF-014 | T-012 | done | `e2e/rules-invalid.spec.ts` |
| E2E-014 | First-use empty states | P1 | UF-015 | T-001 | pending | — |
| E2E-015 | Graph opens a note | P0 | UF-004 | T-008 | done | `e2e/graph.spec.ts` |
| E2E-016 | Delete all data | P1 | UF-016 | T-014 | done | `e2e/delete-all.spec.ts` |
| E2E-017 | Crafted route | P1 | UF-019 | T-014 | done | `e2e/routes.spec.ts` |
| E2E-018 | Hostile text renders as text | P0 | UF-017 | T-015 | done | `e2e/hostile-content.spec.ts` (TC-041 manual) |
| E2E-019 | Headers and framing | P1 | UF-019 | T-001 | pending | — |
| E2E-020 | Same-origin only during OCR | P1 | UF-001 | T-003 | pending | — |
| E2E-021 | Matched rule row (P1) | P2 | UF-006 | T-016 | pending | — |
