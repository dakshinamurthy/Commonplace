# Code Review: Commonplace Prototype

## TL;DR

- **Verdict: Approve.** 0 Critical, 0 Major, 15 Minor, 8 Nit. Every security-review Critical/High/Medium finding (F-1, F-3, F-5, F-6, F-7) is answered by code and a test; so is every Low and Info finding except the P1 folder-watch one (F-13), which belongs to a feature that is not built.
- **Readable-code limits hold with zero exceptions.** `npx eslint .` and `npx tsc --noEmit` both exit 0, and there is no `limit:` comment or limit-rule `eslint-disable` anywhere. The three `eslint-disable` lines are for `no-control-regex` only.
- **Biggest maintainability risks are not rule violations.** They are the hand-rolled Markdown sanitiser (`src/export/escape.ts`), the OCR queue (`src/capture/ocrQueue.ts`), four hand-made global stores in `ui/`, signal knowledge spread over six places in `rules/`, and the Worth watching? form plumbing. Ranked list in the Maintainability section.
- **Before the next phase:** nothing blocks. Worth fixing soon: the missing deploy note (M-1), the stale test-plan statuses (M-6), and the two fixed sleeps in Playwright tests (M-3).
- **Not verified here:** Playwright (needs servers and browsers) was not run. Vitest ran with `--configLoader native` in a read-only sandbox: 421 tests passed, 11 skipped, and 2 files (`tooling/demo-build.test.ts`, `tooling/ocr-assets.test.ts`) failed on `EPERM` writing `public/ocr/` and `dist-demo/`. Those two failures come from the sandbox, not from the code. The 11 skips come from those two files not running; a grep finds no `skip`, `todo` or `only` in any test.

## Verdict: Approve

## Summary

The build follows the design closely. Every P0 requirement (R-001 to R-016) has code and at least one test, the module map in `docs/architecture.md` is respected (checked by import analysis: `rules`, `ocr` and `notes` import nothing from `src/`; `capture` imports only `notes` and `ocr`; `search`, `related`, `export` import only `notes`), and the untrusted-content rules (ADR 0006) are enforced by code, a source-scanning test and an E2E sweep. Findings are all Minor or Nit: doc and plan drift, a handful of duplicated patterns, two fixed sleeps in E2E tests, one N+1 read pattern, and five spots that will be costly to change later.

Already-known gap, not re-reported: `docs/issues/0001-rules-parser-test-gaps.md` (four untested parser checks).

## Findings

Stack is **frontend** for every row (the only stack).

| # | Severity | Category | File | Line | Finding | Suggestion |
|---|----------|----------|------|------|---------|------------|
| M-1 | Minor | Security / docs (F-2, F-11; M-2, M-11) | `README.md` | 1 | README is 13 bytes. Security M-2 says "hosting must send `frame-ancestors 'none'`, `nosniff`, `no-referrer`" and M-11 says "serve from a dedicated origin"; `test-plan.md:66` refers to a "deploy note". Only `vite preview` (`vite.config.ts:45`) sends the headers, so a plain static host gets a `<meta>` CSP with no `frame-ancestors`. The Delete-all confirm step limits the harm. | Add a short deploy section: the three headers with their values, "dedicated origin", and `commonplace-demo` DB name note. Link it from `docs/architecture.md`. |
| M-2 | Minor | Performance (5c N+1) | `src/ui/graph/graphModel.ts` | 12 | `Promise.all(notes.map(note => linksFrom(note.id)))`; `linksFrom` (`src/notes/links.ts:33-37`) reads the whole `links` store each call, so N notes cost N full scans, and `countLinks` (line 18) adds N x E. `src/export/buildExport.ts:23` repeats the pattern. Fine at the pilot's 30 notes, slow at thousands (D-5 targets thousands). | Add `listLinks()` to `notes` (one `getAll('links')`) and group by `fromId` in memory, or read `IDBKeyRange.bound([id], [id, '￿'])` per note. Use it in the graph and in export. |
| M-3 | Minor | Test fragility (4e) | `e2e/ocr.spec.ts`, `e2e/headers.spec.ts` | 95; 42 | `page.waitForTimeout(8000)` and `waitForTimeout(1000)` prove an absence by sleeping. Slow, and either too short on a slow runner or wasted time on a fast one. | ocr.spec: expose a deterministic signal (poll `storedCounts` for N stable reads, or `expect.poll(..., { intervals })` over the window) and drop the 8 s sleep. headers.spec: `await frame.waitForLoadState()` or assert on the frame's `url()` with `expect.poll`. |
| M-4 | Minor | Test coupling (4e) | `src/ui/safeRendering.test.ts` | 33-34, 82, 91-120 | Asserts the exact text of source lines (`/const href = safeHttpUrl\(url\)/`, `/src=\{imageUrl\}/`) and magic counts (`> 50` files, `>= 6` hrefs). A harmless rename or formatter run fails the test; a real regression with different wording passes it. | Keep the banned-API greps (lines 38-60). Replace the exact-source checks with behaviour: `e2e/hostile-content.spec.ts` `expectInert` already checks every rendered `href` and `src`. Drop the count assertions or compute them from the file list. |
| M-5 | Minor | Duplication / test gap (F-14, TC-SEC-014) | `src/ui/logFailure.ts`, `src/capture/logFailure.ts` | 1-5 | Byte-for-byte copies (the map forbids `capture` importing `ui`). TC-SEC-014 "forced failures log no text" is tested only for the `capture` copy (`ocrQueue.test.ts:165`); the `ui` copy, used about 20 times, is covered only indirectly (`loadRules.test.ts:62`). | Second real caller exists, so a shared home is justified: add `src/shared/logFailure.ts` (update the map: allowed from every module) and keep one TC-SEC-014 test. |
| M-6 | Minor | Plan traceability (4a) | `.sdlc/commonplace-prototype/test-plan.md`, `manual-test-checklist.md` | 521-534; 1-9 | Rows E2E-007, 010, 011, 014, 019, 020 still say `pending` and "no file", yet specs exist (`discard`, `upload-rejected`, `ocr`, `empty-state`, `headers`, `ocr`). Tests for T-019 cite `TC-043` / `E2E-022`, which the plan does not define. TC-039, TC-040, TC-042 are manual cases in the plan but absent from the manual checklist (only TC-041 is there). `tasks.md` T-016/T-017 are `pending` (optional P1). | Update the status table and file column, add TC-043/E2E-022 to the plan, add the three manual rows (Status: not run). |
| M-7 | Minor | Duplicated logic (5d) | `src/ui/inbox/useDraftForm.ts` / `src/ui/notes/useNoteForm.ts`; `src/ui/inbox/DraftReview.tsx` / `src/ui/notes/NoteEditor.tsx`; `routes.ts` / `buildExport.ts` | 24 / 30; 22-26 / 14-17; 13 / 10 | The edits object `{ ...values, tags: values.tags.split(','), urls: values.urls.split('\n') }` is written twice; `DraftValues` and `NoteValues` are the same type; the four-field Title/Text/Tags/URLs block is copied; the `FAILED` sentence is defined four times (`DemoInbox.tsx:30`, `useDraftForm.ts:11`, `useNoteForm.ts:8`, `useWorthWatching.ts:8`); the UUID regex is defined twice; the "newest first by `capturedAt`" sort appears four times (`notes.ts:18`, `drafts.ts:26`, `noteIndex.ts:49`, `buildExport.ts:16`). | `ui/noteForm.ts` exporting `NoteValues`, `toEdits(values)` and `FAILED_MESSAGE`; a `NoteFields` component used by both forms; export `isUuid` from `notes`; one `byCapturedAt` comparator in `notes`. |
| M-8 | Minor | Duplicated logic (5d) | `useDrafts.ts:21-40`, `useNoteSearch.ts:16-35`, `NoteView.tsx:13-33`, `useGraph.ts:11-24`, `useRelated.ts:46-62`, `useRepeated.ts:12-21` | as listed | Seven near-identical "load, guard with `cancelled`, set ready or error, log" effects. | `useLoad(read, deps)` returning `{status:'loading'} \| {status:'error'} \| {status:'ready', value}`. Seven callers satisfy "a second real use". |
| M-9 | Minor | Correctness (edge) | `src/ui/settings/deleteEverything.ts` | 10 | `cancelAllOcr()` runs before the delete. If another tab blocks the delete, the data stays but every OCR job is already cancelled, so drafts being read never finish; the next Inbox visit marks them `failed` (`failInterruptedOcr`). The comment at line 8 says a blocked delete leaves things "as they are". | Cancel OCR only after `deleteAllData()` returns `ok` (the generation check plus `updateDraftIfExists` still stop a late write), or on `blocked` re-queue nothing but leave the jobs running. Add a unit test for the blocked path asserting OCR still completes. |
| M-10 | Minor | Consistency | `src/ui/watch/loadRules.ts` | 10 | `RULES_URL = '/rules/viewing-rules.md'` ignores `BASE_URL`, while OCR assets use it (`src/ocr/worker.ts:43`). A build served from a sub-path loads OCR but 404s on the rules and shows "could not load". | Build the URL from `import.meta.env.BASE_URL` the same way `appBase()` does; add one test. |
| M-11 | Minor | Maintainability, top-5 #1 | `src/export/escape.ts` | 17-112 | See Maintainability. | See Maintainability. |
| M-12 | Minor | Maintainability, top-5 #2 | `src/capture/ocrQueue.ts` | 31-135 | See Maintainability. | See Maintainability. |
| M-13 | Minor | Maintainability / hidden coupling, top-5 #3 | `src/ui/inbox/useDrafts.ts`, `src/ui/notes/noteSearch.ts`, `src/ui/watch/useRules.ts`, `src/ui/blobUrls.ts` | 10-15; 8-41; 7-30; 3-23 | See Maintainability. | See Maintainability. |
| M-14 | Minor | Maintainability, top-5 #4 | `src/rules/classify.ts`, `signals.ts` | 37-39, 56-90, 110-126; 11-33 | See Maintainability. | See Maintainability. |
| M-15 | Minor | Maintainability, top-5 #5 | `src/ui/watch/useWorthWatching.ts`, `FindingsFields.tsx`, `ClaimsFields.tsx` | 20; 4-6, 20; 3, 12 | See Maintainability. | See Maintainability. |
| M-16 | Minor | Test alignment (5f) | `src/ui/inbox/useDraftForm.ts` | 67-83 | `useOcrFill` (keep the reviewer's typed text when OCR finishes late) has no test at any level: a grep of `e2e/` and `src/` finds none, and Vitest runs without a DOM. Breaking the `edited` set would silently overwrite typed text. | One Playwright test: upload, type in Text before OCR ends (use a slow image or a route delay), assert the typed text survives and the URLs field still fills. |
| N-1 | Nit | Type safety | `src/search/noteIndex.ts:45`; `src/export/buildExport.ts:19,25`; `src/ui/notes/useRelated.ts:24` | | `as Note`, `as string` casts; `change(write: () => Promise<{ ok: boolean; reason?: string } \| void>)` accepts anything. | Throw on a missing map entry instead of casting; type `write` as `Promise<AddLinkResult \| void>`. |
| N-2 | Nit | Hidden coupling | `src/ui/inbox/useUpload.ts` | 26 | Storage-full is detected by `'reason' in result`, because `AddImageResult` failures without a reason are another shape. | Give the plain failure `reason: 'invalid'` and test `result.reason === 'storage-full'`, as the other forms do. |
| N-3 | Nit | Dead code / one-use wrappers | `useWorthWatching.ts:43`; `notes/db.ts:25-32,42`; `notes/notes.ts:38-40` | | `if (saved.note.findings)` is always true after a save; `databaseName()` only forwards to `dbName()`; the `closeDb` comment still says "Delete all later"; `updatePrepared` wraps one call. | Delete the branch and the wrappers; refresh the comment. |
| N-4 | Nit | Style | `parseRules.ts` (4 lines), `FindingsFields.tsx` (4), `ClaimsFields.tsx` (2) and others | | Lines up to about 190 characters; no formatter is configured, so style drifts. | Add Prettier (printWidth 120) or ESLint `max-len` as a warning. |
| N-5 | Nit | Doc drift | `docs/architecture.md`; ADR 0006 | | `capture` is said to own "drafts" and write `attachments`; both live in `notes` (`capture` calls `saveDraft`). ADR 0006 points to `src/ui/` and `index.html`, but the CSP is built in `vite.config.ts`. | Edit both. |
| N-6 | Nit | Performance | `src/ui/App.tsx:38`, `src/ui/inbox/Inbox.tsx:13` | | `useDrafts()` runs twice (shell badge and Inbox), so each change reads IndexedDB twice. | Lift one call, or accept (cheap at 20-draft cap). |
| N-7 | Nit | Test side effects | `tooling/ocr-assets.test.ts`, `tooling/demo-build.test.ts` | | Both write into the real `public/ocr/` and `dist-demo/`, so they fail in a read-only checkout (as in this review's sandbox). | Copy into `os.tmpdir()` for the test. |
| N-8 | Nit | Test traceability (4a) | `src/capture/storageFull.test.ts`, `src/notes/listNotes.test.ts`, `src/rules/parseRules.test.ts` | | No `TC-` or `E2E-` id in the file (other tests carry one). | Add the id as a comment. |

### Severity Definitions
- **Critical**: Must fix before merging. Security issue, data loss risk, or broken functionality.
- **Major**: Should fix. Significant quality concern, missing test coverage, or performance risk.
- **Minor**: Nice to fix. Style issue, minor improvement, or documentation gap.
- **Nit**: Optional. Cosmetic or preference-based suggestion.

## Maintainability Pass

### `limit:` exceptions

**There are none.** A search for `limit:` finds only the config comment (`eslint.config.js:6`) and unrelated prose; the only `eslint-disable` lines are `no-control-regex` (`src/export/safeFilename.ts:4`, `src/notes/safeUrl.test.ts:64`, `e2e/hostile-content.spec.ts:59`) and each carries its reason. `.sdlc/config.yaml` sets no `code_limits:` override, so the defaults (40 / 300 / 3 / 10 / 4) apply, and the linter enforces them (`eslint.config.js:8-14`) with `tooling/lint-rules.test.ts` proving each rule fires. Longest source file: `parseRules.ts` at 172 lines. Re-linting at tighter thresholds (28 lines, complexity 7, depth 2) shows the pressure points are small: `useDraftForm` 38 lines, `useWorthWatching` 38, `useUpload` 36 (complexity 8 in `onFileChosen`), `Shell` 36, `buildSearchIndex` 34, and a cluster of complexity 8-10 in `trimEnd`, `readWebpSize`, `parseRow`, `holds`. None exceeds a limit, so nothing needs a justification.

Other 5d.1 checks: module purposes match `docs/architecture.md` (minor drift in N-5); wrappers with one use are small (N-3); control flow is plain (early returns, small helpers); comments carry decision references (D-n, M-n, F-n); there is no commented-out code. **Trace test:** upload to kept note is `ui/useUpload` to `capture/addImage` to `notes/saveDraft` (and `capture/ocrQueue` to `ocr/worker`), then `ui/useDraftForm` to `notes/keepDraft`, which is 3 to 4 hops; every file belongs to a mapped module. Pass.

### The 5 hardest-to-maintain spots, ranked

**1. `src/export/escape.ts:17-112` (133 lines).** A hand-written Markdown sanitiser made of four scanners (`escapeBody`, `neutraliseQueryPrefixes`, `neutraliseUnsafeLinks`, then `hasSafeTarget`, `targetEnd`, `skipBlank`, `isBlank`), where each function's correctness depends on how Dataview, Templater and CommonMark treat a character. Comments are longer than the code, and one admits a known gap ("an entity-encoded scheme is not an address and fails, though a viewer would decode it"). It guards the only data leaving the app (F-3), so a wrong edit is silent. *Simplify:* decide with the spec owner whether exported note text needs live links at all (TC-SEC-016 currently says `[ok](https://example.com)` stays live). If not, replace `neutraliseUnsafeLinks` and its four helpers (lines 60-112, about 50 lines) by escaping every `](` and `]:` unconditionally, which makes the output safe by construction. If live links are required, move the link scanner into its own file `escapeLinks.ts` and add a randomised test that asserts the invariant "no `](` or `]:` in the output is followed by a non-http target".

**2. `src/capture/ocrQueue.ts:31-135`.** One class holds a waiting list, a running slot, a lazily created worker, a timeout, an abort hook, and two overlapping staleness flags (`entry.cancelled` and `entry.generation`, combined in `isStale` at line 62). `#recognizeWithin` (109-122) builds a rejecting promise inside `new Promise` and stores its `reject` on the entry (`entry.abort`) so another method can call it; `enqueue` (57-58) uses a no-op placeholder for `settle`. To understand "what happens on Discard while running" you must read five methods. *Simplify:* extract `raceWithTimeout(work, ms, signal)` that takes an `AbortSignal` (one `AbortController` per entry replaces `abort` and `cancelled`); replace `generation` by keeping finished-but-unwritten entries in an `inFlight` set that `cancelAll` also marks; `isStale` becomes `entry.signal.aborted`. Keep the existing tests (`ocrQueue.test.ts`), which already pin the behaviour.

**3. Four hand-made global stores in `ui/`, wired by hidden imports.** `useDrafts.ts:10-15` (a `window` event), `notes/noteSearch.ts:8-41` (module singleton plus another `window` event), `watch/useRules.ts:7-30` (module singleton plus a listener `Set`), `blobUrls.ts:3-23` (a registry). Nothing says they exist as a group: `deleteEverything.ts:4-14` reaches into `notes/noteSearch` and `blobUrls`, `inbox/useDraftForm.ts:5` imports a search store from the `notes/` folder, `DemoInbox.tsx:7` imports `openKeptNote` from a hook file, and `useDraftForm.ts:55-59` triggers three effects at once. Adding a screen means knowing every event name. *Simplify:* create `src/ui/stores/` with one tiny `createStore(initial)` (`get`, `set`, `subscribe`, usable with `useSyncExternalStore`, as `useRules` already does) and move the four there; give `deleteEverything` a single `resetUiState()` that lists them; move `openKeptNote` next to `routeHash`.

**4. Signal knowledge spread over six places in `src/rules/`.** Adding one signal means editing the `SIGNALS` map (`signals.ts:11-18`), the `PLACEHOLDERS` map (`:25-33`), the `SignalName` and `Placeholder` unions (`types.ts:23,29-36`), `signalValue` (`classify.ts:41-54`), `partOf` (`:76-90`), `valueOf` (`:110-126`), and `public/rules/viewing-rules.md`. `rank()` (`classify.ts:37-39`) hard-codes `value === 'high' ? 1 : 0` even though `signals.ts:16` already declares the ordered values, so a second ordered signal would compare wrongly with no error. `resolve()` fills blanks only so the two switches can run. *Simplify:* give each `SIGNALS`/`PLACEHOLDERS` entry a `read(findings)` function and make `rank` use `spec.values.indexOf(value)`; then `partOf`, `valueOf`, `signalValue` and `resolve` shrink to table lookups (about 60 lines fewer) and a new signal is one table row plus a type union member.

**5. Worth watching? form plumbing: `src/ui/watch/useWorthWatching.ts:20`, `FindingsFields.tsx:4-6,20`, `ClaimsFields.tsx:3,12`.** Child components take `form: ReturnType<typeof useWorthWatching>` (the whole 9-member hook result) and the hook takes `Pick<ReturnType<typeof useRules>, 'current'>`, so a component's real inputs are invisible and changing the hook changes every child. The same findings shape then exists four times (`notes/types.ts:31`, `rules/types.ts:4`, the string-valued `FormValues` in `findingsForm.ts:6`, and the `unknown`-typed validator in `findingsFields.ts`), joined by casts (`findingsForm.ts:61,68`, `findingsFields.ts:43,48,89`). *Simplify:* name the contract (`type FindingsFormApi = { values; setField; changeClaim; addClaim; removeClaim }`) and pass only that to `FindingsFields`/`ClaimsFields`; pass `loadRules: () => Promise<Rule[] | undefined>` to the hook instead of the `Pick`; keep the two documented copies (notes vs rules) but derive `FormValues` mechanically in one test that fails when a field is added to `Findings` and not to the form.

Honourable mentions (covered by M-7 / M-8): the seven copies of the load effect, and the duplicated form blocks.

## Checklist Results

### Test checklist (`test-checklist.md`)

| Section | Result | Evidence |
|---------|:------:|----------|
| 4a Coverage completeness | Pass with notes | Every P0 case has a test: units (`src/*/*.test.ts`) and E2E specs carry `TC-`/`E2E-` ids. P1/P2 cases not built have no feature behind them (TC-016, 036, 037, 038 for R-100/R-101; TC-039/040/041/042 are manual). Plan status table is stale (M-6); three test files lack ids (N-8). |
| 4b Assertion quality | Pass | Error cases assert exact message strings (`parseRules.test.ts`, `validateUpload.test.ts`, `loadRules.test.ts`); boundaries covered (2048-char URL, 59,999 vs 60,000 ms, Jaccard 0.6 by integers). Expected values come from the spec (e.g. "Skim · 10:38-16:40"). Tests use public seams and mock only the OCR worker and `fetch`. Known tautology risk: none found. |
| 4c Structure and conventions | Pass | `*.test.ts` next to the source, `describe`/`it`, `fake-indexeddb` with a fresh `IDBFactory` per test (`drafts.test.ts:34-37`). |
| 4d Independence | Pass | DB reset per test; fake timers restored in `afterEach` (`ocrQueue.test.ts:29-32`); Playwright contexts are isolated; custom-rules singleton dropped in `afterEach` (`useRules.test.ts:20-23`). N-7: two tooling tests write to the repo. |
| 4e Gaps and risks | Findings | M-3 (fixed sleeps), M-4 (source-text assertions), M-16 (`useOcrFill` untested). Folder watch (R-100) and matched row (R-101) are not built, as the plan allows (P1). |
| 4f Security test coverage | Pass | TC-SEC-001 to 016 all map to a test except 013 (folder watch, P1, not built). No `skip`/`todo`/`only`. See the traceability table. AI/LLM cases: N/A (`ai_driven: false`). Caveat: TC-SEC-014 covers one of two `logFailure` copies (M-5). |
| 4g KB compliance | N/A | No knowledge base loaded. |
| 4h Golden dataset | N/A | `ai_driven: false`, no `golden-data.json`. |
| 4i Eval results | N/A | `ai_driven: false`. |

### Implementation checklist (`implementation-checklist.md`)

| Section | Result | Evidence |
|---------|:------:|----------|
| 5a Correctness | Pass | All P0 requirements implemented (table below). No stubs or `TODO` placeholders. No feature flag exists (design says none). Data shapes match the technical design (four stores, `links` keyed `[fromId,toId]` with a `toId` index). Open: T-016/T-017 are optional P1 and unbuilt. |
| 5b.1 Traditional security | Pass | No auth surface (D-1). No SQL/shell/eval (source scan test + grep). Output encoded as text; `href` only via `SafeLink`/`routeHash`. CSP and headers tightened versus a default build (`vite.config.ts:7-20`). The single `fetch` is the constant rules path (`loadRules.ts:23`). Uploads checked by magic bytes, size and megapixels before decode (`addImage.ts:22`, `validateUpload.ts`). IDs from `crypto.randomUUID`; no `Math.random`. No secrets. Deserialisation: rules parsed into `Map`-backed specs, never to property names (M-6). Races: `keepDraft`, `updateDraftIfExists`, `rewriteNote`, `addLink` each use one transaction. Gaps are M-1 (deploy note) only. |
| 5b.2 AI / LLM security | N/A | No LLM, agent or retrieval surface. Dependencies verified: all 23 are pinned exactly, from `registry.npmjs.org`, with integrity hashes in the lockfile, installed and listed by `npm ls`; none looks like a typosquat. I could not check download counts offline; CI runs `npm audit --audit-level=high`. |
| 5b.3 Forbidden patterns | Pass | Zero hits for `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write`, `srcdoc`; the test `safeRendering.test.ts:38-60` keeps it that way. TLS and CORS untouched. |
| 5c Performance | Minor | Bounded input everywhere (caps M-12, queue 20, 10 MB, 25 MP, 256 KB, 200 rows). N+1 on links (M-2). No blocking calls. |
| 5d Code quality | Minor | Conventions consistent. Duplication (M-5, M-7, M-8); dead branch (N-3). Error handling follows one pattern (typed results; `logFailure`). |
| 5d.1 Readability | Pass | Linter passes with zero exceptions; modules match the map; trace test passes at 3-4 hops; no commented-out code. Top-5 risks listed above as Minor (they are not rule violations). |
| 5e Backward compatibility | N/A | Greenfield. |
| 5f Test alignment | Minor | Each source module has a test, apart from the UI hooks and components, which only E2E reaches (M-16). The four parser gaps are tracked in `docs/issues/0001`. |
| 5g Product terminology | Pass | Spec terms (draft, note, finding, rules file, verdict, Worth watching?) used consistently; one UI string and module name per concept. No `GLOSSARY.md` exists. |
| 5h KB pattern compliance | N/A | No KB loaded. |
| 5i Observability | Pass | MVP has no events or metrics; logging is `console.error(static, err.name)` only (M-14). No analytics or network libraries added. |

## Security-review Traceability

| Finding | Sev | Answered by (code) | Test | Status |
|---------|-----|--------------------|------|:------:|
| F-1 demo CSP | Med | `scripts/csp-hashes.mjs`, `vite.demo.config.ts:15-30`; served CSP `vite.config.ts:7-20` | TC-SEC-001: `tooling/csp-hashes.test.ts`, `tooling/demo-build.test.ts`, `e2e/csp.spec.ts`, `e2e/demo.spec.ts` | Addressed |
| F-2 CSP gaps, framing | Low | `vite.config.ts:11-20,45` (header version adds `frame-ancestors`) | TC-SEC-002: `e2e/headers.spec.ts` | Addressed in code; deploy guidance missing (M-1) |
| F-3 export escaping | Med | `src/export/escape.ts`, `buildExport.ts:51-62` | TC-SEC-003/016: `buildExport.test.ts` | Addressed |
| F-4 filenames | Low | `safeFilename.ts`, `buildExport.ts:32-38` | TC-SEC-004: `safeFilename.test.ts`, `buildExport.test.ts` | Addressed |
| F-5 decode bound, OCR time | Med | `imageHeader.ts`, `validateUpload.ts:17-23`, `ocrQueue.ts` (60 s, 20 pending) | TC-SEC-005: `validateUpload.test.ts`, `ocrQueue.test.ts` | Addressed |
| F-6 rules parser | Med | `parseRules.ts`, `parseCondition.ts`, `signals.ts`, `limits.ts`, `loadRules.ts:33-34` (size before `.text()`), `RulesBanner.tsx` | TC-SEC-006: `limits.test.ts`, `parseRules.test.ts`, `loadRules.test.ts`, `e2e/rules-invalid.spec.ts` | Addressed (four extra checks tracked in issue 0001) |
| F-7 URLs | Med | `safeUrl.ts`; `SafeLink.tsx`; `routes.ts` UUID check; `detectUrls.ts`; `buildExport.ts:54` | TC-SEC-007/015: `safeUrl.test.ts`, `safeRendering.test.ts`, `routes.test.ts`, `e2e/hostile-content.spec.ts`, `e2e/routes.spec.ts` | Addressed |
| F-8 CDN loads | Low | `src/ocr/worker.ts:17-30` (local paths, `workerBlobURL:false`); `worker-src 'self'` | TC-SEC-008: `worker.test.ts`, `e2e/ocr.spec.ts` (E2E-020) | Addressed |
| F-9 supply chain | Low | `scripts/copy-ocr-assets.mjs`, `public/ocr/SHA256SUMS`, `.npmrc`, `ci.yml`, exact pins | TC-SEC-009: `tooling/ocr-assets.test.ts` | Addressed (test not runnable in sandbox) |
| F-10 races | Low | `drafts.ts:38-56,72-81`, `ocrQueue.ts` generation, `discardDraft.ts` | TC-SEC-010: `drafts.test.ts`, `addImage.test.ts`, `e2e/ocr.spec.ts` | Addressed (edge in M-9) |
| F-11 data at rest, delete | Low | `deleteAll.ts`, `deleteEverything.ts`, `db.ts:38` (`blocking`), `blobUrls.ts`, demo DB name | TC-SEC-011: `deleteAll.test.ts`, `deleteEverything.test.ts`, `e2e/delete-all.spec.ts` | Addressed; "dedicated origin" note missing (M-1) |
| F-12 caps | Low | `noteFields.ts`, `findingsFields.ts` | TC-SEC-012: `notes.test.ts`, `findings.test.ts` | Addressed |
| F-13 folder watch | Low | Not built (T-017 optional, pending) | TC-SEC-013: none | Not applicable until T-017 |
| F-14 log leakage | Low | both `logFailure.ts`; `no-console` in `eslint.config.js:25` | TC-SEC-014: `ocrQueue.test.ts:165` (one copy only) | Addressed (M-5) |
| F-15 secure context | Info | `App.tsx:24` | `e2e/csp.spec.ts` | Addressed |
| F-16 dev server vs CSP | Info | `playwright.config.ts` `preview` project; CI runs it | `headers.spec.ts`, `csp.spec.ts` skipped on `dev` | Addressed |
| F-17 review model unset | Info | n/a | n/a | No action |

## Coverage Assessment

### Requirements Coverage

| Requirement | Covered by Tests | Covered by Code | Gap |
|-------------|:----------------:|:---------------:|-----|
| R-001 upload and reject | Yes | Yes | |
| R-002 OCR, URLs, "No text found" | Yes | Yes | |
| R-003 review, Keep, Discard | Yes | Yes | |
| R-004 edit note | Yes | Yes | |
| R-005 local storage, storage full | Yes | Yes | |
| R-006 search | Yes | Yes | |
| R-007 related notes | Yes | Yes | |
| R-008 links, backlinks, graph | Yes | Yes | N+1 read (M-2) |
| R-009 repeated idea | Yes | Yes | |
| R-010 Markdown export | Yes | Yes | |
| R-011 findings entry | Yes | Yes | |
| R-012 classify | Yes | Yes | |
| R-013 verdict apart from claims | Yes | Yes | |
| R-014 runtime rules, custom file | Yes | Yes | |
| R-015 readable rules errors | Yes | Yes | four checks untested (issue 0001) |
| R-016 standalone demo | Yes | Yes | |
| R-100 folder watch (P1) | No | No | Not built (T-017 pending, optional) |
| R-101 matched row (P1) | No | No | Not built (T-016 pending, optional) |
| R-200 sponsorship (P2) | No | No | Deferred by design |

### Test Plan Coverage

"Test Passes" reflects what I could run: Vitest in a read-only sandbox (421 passed); Playwright not run.

| Test Case | Has Test | Test Passes | Notes |
|-----------|:--------:|:-----------:|-------|
| TC-001 to TC-006, TC-008, TC-009, TC-013, TC-015 (E2E P0) | Yes | Not run | Specs `capture-to-search`, `edit-note`, `links`, `export`, `classify`, `repeated`, `rules-runtime`, `demo`, `rules-invalid`, `graph` |
| TC-007, TC-010, TC-011, TC-012, TC-014 | Yes | Not run | `discard`, `upload-rejected`, `ocr`, `storage-full`, `empty-state`; plan still marks several `pending` (M-6) |
| TC-016, TC-036, TC-037, TC-038 | No | N/A | R-100/R-101, P1/P2, features not built |
| TC-017 to TC-034 (unit) | Yes | Yes | 421 unit tests pass |
| TC-035 lint limits and CI | Yes | Not run in sandbox (needs write) | `tooling/lint-rules.test.ts`; lint, tsc exit 0 |
| TC-039, TC-040, TC-041, TC-042 (manual) | Checklist has TC-041 only | N/A | Add three rows (M-6) |
| TC-043 / E2E-022 (T-019) | Yes | Yes (unit) / Not run (E2E) | Not defined in the plan (M-6) |
| TC-SEC-001 to 012, 014, 015, 016 | Yes | Unit yes; E2E not run | TC-SEC-009 not runnable in sandbox |
| TC-SEC-013 | No | N/A | Folder watch not built |

## Meta-review

1. **Review prompt.** The task gave the three checklists, the readability rules, the artifacts and the code paths, so context was sufficient. One gap in the prompt: it did not say whether Playwright could be run. I did not run it, and I say so rather than mark E2E tests as passing.
2. **False negatives (items marked passing).**
   - *XSS / output encoding:* I relied on a source scan, `SafeLink` routing and the E2E sweep. The sweep only plants known payloads (`<img onerror>`, `javascript:`, a `dataviewjs` fence). The export sanitiser (item 1 of the top 5) cannot be proven by examples alone, so I recommend a randomised invariant test; this is within M-11 rather than a new finding.
   - *Race conditions:* each multi-store write is one transaction, and the tests use one `fake-indexeddb` instance. Two real tabs are tested only for Delete-all. The cross-tab case "tab B marks tab A's pending draft `failed`, then A's OCR writes `done`" ends consistent, so I did not raise it.
   - *Resource limits:* caps hold per input; there is no cap on total stored notes or total IndexedDB size beyond the browser quota, which the design accepts (D-23).
   - *Supply chain:* names and integrity were checked offline; download counts were not. Covered by CI `npm audit` plus the lockfile.
   - *CSP:* `img-src` allows `data:` (the design lists it). It widens the policy slightly with no feature that needs it in the served build; not raised because the design approved it.
3. **False positives (severity corrections).** Three findings were considered Major first and lowered:
   - M-2 (N+1 on links): lowered to Minor; the spec's pilot is 30+ notes and no scale target covers the graph.
   - M-1 (deploy note): lowered to Minor; the security finding it serves is Low and the Delete-all confirm step bounds the clickjacking risk.
   - M-3 (fixed sleeps): lowered to Minor; the sleeps make tests slow, not wrong, and one comment in `discard.spec.ts:12` shows the author already moved the worst case to polling.
   The five maintainability items are judgement calls, not rule breaks (the linter passes with no exception), so each is Minor even though they rank first in effort.
4. **Review gaps.** Not reviewed in depth: `src/search/highlight.ts` edge cases (offset handling when lowercasing changes length falls back to no highlight, which is safe), `public/rules/viewing-rules.md` content beyond the grammar, CSS (`app.css`), `docs/wireframes.html`, and the 18 conversation and flow documents in `.sdlc/`. Cross-file interaction checked: the delete-all path across `capture`, `notes`, `search` and `ui` (found M-9). `[META]` additions: **[META] M-9** was found only while tracing the delete-all path for the false-negative review of race conditions.

## Verdict Rationale

**Approve.** There is no Critical or Major finding. Security: every Medium finding has code and a test, and the only partly open items are documentation (M-1) and one test copy (M-5). Correctness: all P0 requirements are implemented and tested, and lint and typecheck pass with no readability-limit exceptions. The Minor findings are worth doing but none blocks the next phase. The five maintainability items are the best use of time if the app grows past the prototype: start with `escape.ts` (item 1) and `ocrQueue.ts` (item 2) because they guard data leaving the app and data being written after a Discard.

## Hand-off to PR Plan

Non-binding hints. The whole app is one greenfield branch (`feature/commonplace-prototype`, 202 files), so a split by layer is the most reviewable.

### Suggested PR Groupings

| Suggested PR | Rationale | Files (representative) | Related Tasks | Notes for Reviewer |
|--------------|-----------|------------------------|---------------|--------------------|
| Group A: Scaffold, CI, lint limits, headers | Build and policy base every other change relies on | `package.json`, `.npmrc`, `eslint.config.js`, `vite.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `tooling/lint-rules.test.ts` | T-001 | Land first. |
| Group B: Storage and capture | `notes` and `capture` with OCR | `src/notes/*`, `src/capture/*`, `src/ocr/*`, `scripts/copy-ocr-assets.mjs`, `public/ocr/SHA256SUMS` | T-002, T-003, T-004, T-005, T-014 | Defines the symbols later groups import. Review `ocrQueue.ts` closely. |
| Group C: Retrieval | search, related, links, graph | `src/search/*`, `src/related/*`, `src/ui/notes/*`, `src/ui/graph/*` | T-006, T-007, T-008, T-009 | Depends on B. |
| Group D: Export | Markdown zip and escaping | `src/export/*`, `src/ui/ExportButton.tsx` | T-010, T-018 | Security-sensitive; review `escape.ts` as its own commit. |
| Group E: Rules and Worth watching? | pure rules module and panel | `src/rules/*`, `public/rules/viewing-rules.md`, `src/ui/watch/*` | T-011, T-012, T-019 | Independent of C and D. |
| Group F: Standalone demo and hostile-content sweep | build variant and cross-screen security tests | `vite.demo.config.ts`, `scripts/csp-hashes.mjs`, `src/ui/inbox/DemoInbox.tsx`, `e2e/demo*.ts`, `e2e/hostile-content.spec.ts` | T-013, T-015 | Land last; it exercises all screens. |

### Cross-PR Concerns

- **Migrations & data backfills**: none (greenfield). The IndexedDB schema version 1 is created in Group B (`src/notes/db.ts`); change it only with an upgrade path.
- **API contracts**: none outside the app. `Findings` exists in `notes` and in `rules` on purpose (the map forbids `rules` importing `notes`); keep the two in step through the compiler at the `ui` call site.
- **Feature-flag staging**: no flags. The demo is a separate build (`build:demo`), not a flag.

### Files Out of Scope for PRs

- `.DS_Store` and `.sdlc/.DS_Store` are tracked in git; remove them and add `.DS_Store` to `.gitignore`.
- `dist/`, `dist-demo/`, `public/ocr/*` binaries — generated or copied by build scripts; only `public/ocr/SHA256SUMS` is committed (already so in `.gitignore`).
