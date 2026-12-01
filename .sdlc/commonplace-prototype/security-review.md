# Security Review — Commonplace Prototype

> Reviewed against `feature-spec.md` (§11) and `technical-design.md`, ADRs 0001–0006 and `docs/architecture.md`. Design-level only: no code exists yet. Follows `templates/doc-standard.md` in BoB.

## TL;DR

- **Verdict: Approve.** No Critical or High findings. The design's core stance (no backend, no network, untrusted text rendered as text, strict CSP) is sound.
- **17 findings: 0 Critical, 0 High, 5 Medium, 9 Low, 3 Info.** All four spec callouts (SC-001..SC-004) are **Resolved**; none waived.
- **Biggest gaps:** the single-file demo cannot satisfy the stated CSP (F-1); the Markdown export can carry content that runs inside Markdown-tool plugins (F-3); image decode and OCR have no dimension or time bound (F-5); rules parsing and URL validation need tighter rules than the design states (F-6, F-7).
- **Before the plan phase:** take the three proposed design edits (E-1..E-3, below) to the user. Everything else is carried by the hand-off notes.
- **Not AI-driven:** no LLM surface. If a later release fills findings automatically from transcripts, re-run this review with the AI steps.

## Verdict: Approve

## Executive Summary

Commonplace is a single-user, browser-only app with no accounts, server or network calls, so the classic web risks (authN/authZ, CSRF, SSRF, SQL injection) do not apply. The real surface is **untrusted content entering the tab** (images, OCR text, a user-loaded rules file, typed findings) and **untrusted content leaving it** (the exported Markdown zip, opened later in a Markdown viewer). Five Medium findings cover those two paths plus resource exhaustion; each is fixed inside the existing modules with no map or ADR change.

## Attack Surface

| Surface | Entry point | Reachable by | Affects |
|---------|-------------|--------------|---------|
| Image upload | `capture/addImage(file)`, drag/drop or picker | Local user; indirectly whoever made the screenshot | Image decode, OCR worker, IndexedDB (R-001) |
| Folder watch (P1) | `showDirectoryPicker` + 5 s poll | Anyone who can write a file into the chosen folder | Same as upload, but with no user action per file |
| OCR output | Text and URLs from the worker | The image's author | Drafts, notes, search index, links |
| Note editor | Title, text, tags, URLs | Local user (may paste hostile text) | IndexedDB, rendering, export |
| Findings form | Goal, segment, reference URL, claims | Local user | Classifier input, rendered reason, links |
| Rules file, served | `fetch('/rules/viewing-rules.md')` | Whoever can change the static host's files | Every verdict |
| Rules file, loaded | File picker, in memory per tab | Whoever handed the user the file | Verdicts for that tab |
| Hash routes | `#/notes/:id` | Any link the user clicks | DB lookup, rendering |
| Export | `export/` builds the `.zip` | Local user; consumer is any Markdown viewer/unzip | Files on disk, Markdown-tool plugins |
| Delete all data | Settings | Local user; a framing page (clickjacking) | All stored data |
| Same-origin storage | IndexedDB | Any other page on the same origin | All notes and images |
| Dependencies and OCR assets | npm packages, WASM, `eng.traineddata` | Package authors, mirrors | Code running in the tab |

## Asset & Trust-Boundary Inventory

```mermaid
flowchart LR
    subgraph Untrusted["Untrusted input"]
        IMG[Image file / watched folder]
        RF[Rules file, served or loaded]
        TXT[Typed notes, findings, URLs]
        HASH[URL hash route]
    end
    subgraph Tab["Browser tab (app origin)"]
        CAP[capture + ocr worker]
        NOTES[notes]
        RULES[rules]
        UI[ui]
        EXP[export]
    end
    subgraph Store["Browser storage"]
        DB[(IndexedDB)]
    end
    subgraph Out["Leaves the app"]
        ZIP[Markdown zip, then any viewer]
        EXT[External link, new tab]
    end
    IMG -- X1 F-5 F-13 --> CAP
    RF -- X2 F-6 --> RULES
    TXT -- X3 F-7 F-12 --> UI
    HASH -- X4 F-7 --> UI
    CAP -- X5 F-10 --> NOTES
    NOTES -- X6 F-11 --> DB
    EXP -- X7 F-3 F-4 --> ZIP
    UI -- X8 F-7 --> EXT
```

*Caption: five zones; each crossing X1..X8 carries the findings that mitigate it. Nothing crosses to a server or LLM (none exists).*

| Asset | Class | Crosses boundary | Persisted | Logged | Used in prompts/training |
|-------|-------|------------------|-----------|--------|--------------------------|
| Original screenshot | Confidential (may hold PII) | X1, X6, X7 | IndexedDB `attachments`, until deleted | No (F-14) | No |
| OCR text, note text, tags | Confidential | X1, X3, X6, X7 | IndexedDB `notes` | No (F-14) | No |
| Findings, claims | Internal | X3, X6 | On the note | No | No |
| Extracted/typed URLs | Internal; hostile | X1, X3, X8 | On the note | No | No |
| Rules file | Internal; hostile if loaded | X2 | Served file; custom copy in tab memory only | No | No |
| Exported zip | Confidential | X7 | User's disk (unencrypted) | No | No |
| Dependencies, OCR WASM and language data | Code | Build, X1 | Repo and `public/ocr/` | No | No |

## Threat Assessment

| Cat | Status | Evidence |
|-----|--------|----------|
| 4a AuthN | N/A | No accounts or sessions (D-1). |
| 4b AuthZ | N/A | Single local user. The only isolation is the browser origin: F-11. |
| 4c Injection | Gap | Magic bytes, 256 KB cap present (D-18, D-21). Missing: decode bound (F-5), parser key handling (F-6), URL validation scope (F-7). No SQL, shell, SSRF or redirect surface: the only `fetch` is a constant same-origin path. |
| 4d Output encoding | Gap | Text-only rendering is right (D-14). CSP incomplete (F-1, F-2); URL fields beyond OCR (F-7); export is output too (F-3). |
| 4e Sensitive data | Risk | Unencrypted at rest, accepted for the MVP (F-11). Nothing leaves the device. |
| 4f Crypto | Pass | UUIDs only, not secrets. Needs a secure context (F-15). |
| 4g Cross-cutting web | Gap | No cookies, CORS or CSRF surface. Headers and clickjacking: F-2. |
| 4h Supply chain | Gap | Pinning and audit stated (D-25); asset provenance, CI absent (F-9); CDN defaults (F-8). |
| 4i Misconfiguration | Gap | Demo CSP (F-1); dev server cannot test CSP (F-16). |
| 4j Logging | Gap | `console.error` can echo content (F-14). No audit trail needed. |
| 4k Resource exhaustion | Gap | F-5, F-12, F-13. |
| 4l Races, logic | Gap | F-10. |

## Findings

| # | Sev | Category | Reference | Location | Finding | Mitigation |
|---|-----|----------|-----------|----------|---------|------------|
| F-1 | Med | Misconfig / XSS defence | CWE-693, A05 | design D-13 vs D-14, Security table | The single-file demo inlines script and CSS, which `script-src 'self'` blocks. On `file://` there is no `'self'` origin either. As written, the demo breaks or someone adds `'unsafe-inline'`. | M-1 |
| F-2 | Low | CSP gaps, clickjacking | CWE-1021, A05 | Security table (CSP) | No `object-src`, `base-uri`, `form-action`, `frame-src`. A `<meta>` CSP cannot set `frame-ancestors`, so a hostile page can frame the app and trick a click on **Delete all data**. | M-2 |
| F-3 | Med | Output encoding (downstream) | CWE-116, CWE-94, A03 | D-8, D-17, `export/` | Note text is untrusted OCR. Exported as Markdown it can hold a `dataviewjs` fence or `<% %>` (executed by some Markdown tools' plugins), raw HTML, or `[[` links. A title with a newline or `---` can inject front-matter keys. Design only says "escapes front matter values". | M-3 |
| F-4 | Low | Path handling | CWE-22, CWE-73 | D-17 | "Filename-safe title" is undefined: `..`, `/`, `:`, reserved names, wiki-link characters, and case-insensitive clashes (macOS/Windows) are not covered. | M-4 |
| F-5 | Med | Resource exhaustion | CWE-400, CWE-409 | D-18, Limits | 10 MB caps file size only. A small PNG can declare 30000×30000 pixels and exhaust memory on decode or OCR. OCR has no timeout or queue limit. Folder watch (P1) feeds files with no user action. | M-5 |
| F-6 | Med | Injection into parser | CWE-1321, CWE-1333, A03 | D-11, D-21 | The rules file is attacker-controlled. Field names and `{reason.placeholders}` from it could reach object keys (`__proto__`) or walk arbitrary paths. Per-cell and per-row-condition limits are absent. A loaded custom file overrides verdicts with no visible sign. | M-6 |
| F-7 | Med | XSS via URLs | CWE-79, CWE-601, A03 | D-14, R-002, R-012 | The URL rule is stated for OCR links. Other URL fields exist: user-edited note URLs, `reference.url` (rendered as "the guide link", R-012), `{reference.url}` in reasons, export `source`. `https?://` prefix matching alone is not validation. | M-7 |
| F-8 | Low | Remote code load | CWE-829, A08 | D-4 | `tesseract.js` defaults to fetching worker, WASM core and language data from a CDN. CSP would block it silently; the likely "fix" is loosening CSP. `blob:` in `worker-src` widens the policy. | M-8 |
| F-9 | Low | Supply chain | CWE-1357, A06/A08 | D-25, SC-004 | WASM and `traineddata` are binaries in `public/ocr/` with no stated provenance. "CI runs `npm audit`" but the project has no CI. JSZip had a prototype-pollution CVE before 3.7.0. Install scripts are not restricted. | M-9 |
| F-10 | Low | Race conditions | CWE-362, CWE-367 | sequence diagram, D-23 | OCR finishing after Discard or **Delete all data** can write the draft back. Keep (save note, delete draft) must be one transaction or two tabs can duplicate or lose it. | M-10 |
| F-11 | Low | Sensitive data at rest | CWE-312, CWE-922 | D-3, D-24, SC-001 | Notes and images are unencrypted; anyone using the profile, or any page on the same origin (shared `user.github.io`, shared `file://` storage in some browsers), can read them. `deleteDatabase` is blocked by other open tabs. | M-11 |
| F-12 | Low | Unbounded input | CWE-770 | Limits table | Note text, tag length, findings fields, claims and URL counts have no caps. | M-12 |
| F-13 | Low | Ingestion control (P1) | CWE-400, CWE-732 | D-16 | Re-scan after reload could import the whole folder; picker could be requested read-write; partial files could be read. | M-13 |
| F-14 | Low | Log leakage | CWE-532 | Logging row | `console.error(err)` can print OCR text, file names or URLs held in error objects. | M-14 |
| F-15 | Info | Environment | CWE-1188 | D-10 | `crypto.randomUUID()` and the File System Access API need a secure context; plain `http://<lan-ip>` fails. | M-15 |
| F-16 | Info | Test coverage | CWE-1008 | config `e2e.base_url` | `base_url` is the Vite dev server (inline HMR scripts, no production CSP). CSP and header tests there prove nothing. | M-16 |
| F-17 | Info | Process | n/a | `.sdlc/config.yaml` | `models.review` is unset; the orchestrator supplied a different model for this review. No design impact. | None; user may set it |

## Spec Callout Resolution

| Spec callout | Category | Severity hint | Resolution | Linked finding | Rationale |
|--------------|----------|---------------|:----------:|:--------------:|-----------|
| SC-001 | Sensitive data | Low | Resolved | F-11 | Notice and Delete-all (D-24) are right. Added: completeness of delete, same-origin guidance. Encryption at rest is **not** required for the MVP: single user, key would be a passphrase, browser profile is the boundary. |
| SC-002 | New attack surface | Med | Resolved | F-3, F-7 (with F-1, F-2) | Text-only rendering (D-14) holds; closed the URL, export and CSP holes around it. |
| SC-003 | New attack surface | Med | Resolved | F-6 (with F-12) | 256 KB / 200-row cap (D-21) kept; added safe key handling, cell caps, a custom-file banner. |
| SC-004 | External dependencies | Low | Resolved | F-9, F-8 | Pinning (D-25) kept; added asset checksums, CI, install-script policy, no CDN loads. |

## AI / LLM Risk Assessment

No AI surface: `ai_driven: false`; OCR is local, non-generative and user-reviewed, and the classifier is a deterministic rule table. LLM01..LLM10: N/A. Re-review if findings are ever filled by a model.

## Mitigation Plan

Each row names where, what, and the test in Hand-Off Notes that proves it.

| # | Where | What | Verified by |
|---|-------|------|-------------|
| M-1 (F-1) | `vite.config.ts`, `index.html` | Generate the CSP at build, two variants. Served build: as in the design plus M-2. Demo build: hash-based (`script-src 'sha256-…'` (no `'wasm-unsafe-eval'`: the demo has no WebAssembly; user, 2026-12-02), `style-src 'sha256-…'`) computed from the inlined blocks; never `'unsafe-inline'`. See E-1 for what the demo does about OCR. | TC-SEC-001 |
| M-2 (F-2) | CSP + host config | Add `object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; style-src 'self'`. Hosting must send `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; `vite preview` sets the same. Delete-all keeps its confirm step. | TC-SEC-001, 002 |
| M-3 (F-3) | `src/export/` | Every front-matter value via `JSON.stringify` (valid YAML, no raw newlines). Body goes through `escapeBody()`: `<` to `&lt;`, `[[` and `![[` backslash-escaped, line-leading fences (backtick or tilde) and `{{` neutralised. Relative links use the sanitised filename only (M-4). | TC-SEC-003 |
| M-4 (F-4) | `src/export/` | `safeFilename()`: drop `/ \ : * ? " < > \| # ^ [ ]` and control chars; trim dots and spaces; reject Windows reserved names; ≤100 chars; empty becomes "Untitled"; clash check is NFC + lowercase. Attachments are `attachments/<uuid>.<ext>` with the extension from the sniffed type. Assert each zip path matches `^(attachments/)?[^/\\]+$`. | TC-SEC-004 |
| M-5 (F-5) | `src/capture/`, `src/ocr/` | Read dimensions from the PNG/JPEG/WebP header before any decode; reject over 25 megapixels. Magic-byte check includes the WebP `RIFF....WEBP` form. OCR queue: one job at a time, at most 20 pending. 60 s OCR timeout marks the draft `failed` and recreates the worker. | TC-SEC-005 |
| M-6 (F-6) | `src/rules/` | Parse into `Map`s. Valid fields are a **fixed list in code**; the Signals section may only name a subset. Unknown field, `__proto__`, `constructor`, `prototype` give a row error. Placeholders resolve through a `switch` on that list, never a dynamic path walk. Caps: 10 conditions per row, 500 chars per cell, 50 placeholders per reason. Check `file.size` before `.text()`. While a custom file is loaded the panel shows "Custom rules: <name>". | TC-SEC-006 |
| M-7 (F-7) | `src/notes/safeUrl.ts` (inside the allowed `notes` module) | `safeHttpUrl(s)`: `new URL`, protocol `http:`/`https:`, no embedded credentials, ≤2048 chars. Called on write, on **every** `href` render (including `reference.url` and reason placeholders, which `rules` returns as tagged segments that `ui` renders), and for export `source`. Link text shows the full URL. | TC-SEC-007 |
| M-8 (F-8) | `src/ocr/` | `createWorker` with local `workerPath`, `corePath`, `langPath`, and `workerBlobURL: false`. Then drop `blob:` from `worker-src` if the build still works. | TC-SEC-008 |
| M-9 (F-9) | `scripts/`, `.npmrc`, CI | Prebuild script copies `tesseract.js-core` and `@tesseract.js-data/eng` (pinned) into `public/ocr/`; `SHA256SUMS` committed and checked by a test. `.npmrc`: `save-exact=true`, `ignore-scripts=true` (allow-list a script only with a written reason). CI: `npm ci`, `npm audit --audit-level=high`. `jszip` ≥ 3.10.1. Verify exact package names against the registry before first install. | TC-SEC-009 |
| M-10 (F-10) | `src/notes/`, `src/capture/` | `keepDraft` is one `readwrite` transaction over `drafts`, `notes`, `attachments`. OCR results go through `updateDraftIfExists` (read and write in one transaction). Discard and Delete-all cancel the job and bump a generation token checked before every write. | TC-SEC-010 |
| M-11 (F-11) | `src/notes/`, `src/ui/`, deploy doc | Delete-all: close connections on `versionchange`, `deleteDatabase`, handle `onblocked` ("Close other Commonplace tabs"), clear the search index, revoke blob URLs, reload. Notice text names the risk: "anyone using this browser profile can read your notes". Serve from a dedicated origin. Demo uses its own DB name and a "demo: do not store sensitive screenshots" banner. | TC-SEC-011 |
| M-12 (F-12) | `src/notes/` | Reject on write with a message: text ≤100,000 chars; tag ≤50; tags ≤20; URLs ≤100 per note; goal ≤500; claims ≤50, each ≤500; `reference.supports` ≤500. Findings validated by a type guard (enums, `mm:ss`). | TC-SEC-012 |
| M-13 (F-13) | `src/capture/` | `showDirectoryPicker({ mode: 'read' })`; handle held in memory only. Ignore files older than the watch start; remember `name+size+lastModified`; at most 10 new files per poll and 20 pending drafts; skip a file whose size changed since the last poll; same validator as upload. | TC-SEC-013 |
| M-14 (F-14) | all `src/` | Log only `err.name` plus a static message. ESLint `no-console` allows only `console.error`; review checks arguments. | TC-SEC-014 |
| M-15 (F-15) | `src/ui/` | On insecure context show "Open over HTTPS or localhost"; never fall back to `Math.random`. | TC-SEC-001 |
| M-16 (F-16) | `playwright.config.ts` | Second project (`webServer`: `vite build && vite preview`, port 4173) for CSP, header and offline tests. | TC-SEC-001, 002, 008 |

### Proposed design edits (orchestrator to take to the user)

- **E-1: demo build and CSP (F-1).** In D-13 add: "`build:demo` emits a hash-based CSP; the demo has no OCR (upload is disabled with 'Upload needs the served app'), because `file://` cannot load the WASM or language data under `connect-src 'self'`." *Question for the user:* is a demo without upload acceptable? **Recommended: yes**, since R-016 only requires classification with embedded rules. The alternative (inlining ~15 MB of OCR data as base64) is not worth it.
- **E-2: limits row (F-5, F-12).** Append to Limits: "≤25 megapixels per image; OCR 60 s timeout, 20 pending; note text ≤100,000 chars; tags ≤50 chars; findings caps per M-12."
- **E-3: D-8/D-17 export rules (F-3, F-4).** Replace "Filename-safe title; escapes front matter values" with the M-3 and M-4 wording.

The CSP string in the Security table also needs the M-2 additions; fold that into E-1.

## Hand-Off Notes

- **User flows (abuse and failure):**
  - UF-SEC-1: a screenshot whose text reads `javascript:alert(1)` or a `dataviewjs` fence is kept and exported; the link is dead (not clickable) and the export is inert.
  - UF-SEC-2: a 30000×30000 image is uploaded; the user sees the size message and nothing is stored.
  - UF-SEC-3: a custom rules file with `__proto__` or 5 MB of rows is loaded; a row error shows and no verdict is given; a valid custom file shows its banner.
  - UF-SEC-4: Discard (or Delete all) during OCR leaves no draft behind.
  - UF-SEC-5: Delete all data while a second tab is open shows "Close other Commonplace tabs".
  - UF-SEC-6: the app is opened inside a hostile iframe and refuses to render.
- **Test plan (adopt as `TC-SEC-`):**

| ID | Proves | Level |
|----|--------|-------|
| 001 | Built CSP (served and demo): no `unsafe-inline`/`unsafe-eval`, hashes match inline blocks, demo loads on `file://` with zero CSP violations, insecure-context message | Vitest on build output + Playwright (preview) |
| 002 | Response headers present; framing the app in an iframe is refused | Playwright (preview) |
| 003 | Export escaping: fence, `<% %>`, `[[`, `<script>`, newline/`---` in title; front matter has only the expected keys | Vitest |
| 004 | Filenames and zip paths: `../x`, `a/b`, `CON`, `Note`/`note` clash, 300-char title, emoji, only-dots | Vitest |
| 005 | Header-declared huge image rejected without decode; PNG-magic polyglot; WebP `RIFF` check; OCR timeout and queue cap with a mocked worker | Vitest |
| 006 | Hostile rules: `__proto__` field, huge cell, 201 rows, 257 KB, unknown placeholder, custom-file banner | Vitest |
| 007 | URL table (`javascript:`, mixed case, leading control chars, `data:`, `vbscript:`, `//x`, `https://u:p@h`, malformed); `<img onerror>` payload in title, text, tag, claim, reason, graph label renders as text | Vitest + Playwright |
| 008 | During upload and OCR every request is same-origin and CSP violations are zero | Playwright (preview) |
| 009 | `SHA256SUMS` matches `public/ocr/`; `npm audit` clean; lockfile exact | CI |
| 010 | Discard and Delete-all during OCR; double Keep from two tabs | Vitest (`fake-indexeddb`) |
| 011 | Delete-all empties every store, index, blob URLs; blocked-by-other-tab path | Vitest + Playwright |
| 012 | Each cap rejects with its message | Vitest |
| 013 | Folder watch baseline, dedupe, per-poll cap, partial-file skip, read-only mode (P1) | Vitest with a fake directory handle |
| 014 | Forced failures log no note text, URLs or file names | Vitest (console spy) |
| 015 | `#/notes/<script>` and a non-UUID id show "not found", no DB call, no echo | Playwright |

- **TDD fixtures:** `fixtures/hostile/` with: malicious note corpus (JS URLs, HTML, fences, front-matter breakers), rules files (prototype keys, oversize, deep rows), generated image headers (huge dimensions, polyglots), a fake directory handle, a mock OCR worker that hangs or returns hostile text. `fake-indexeddb` is the one new dev dependency; it is test-only.
- **Implementation constraints:** no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or Markdown-to-HTML; no `href` that has not passed `safeHttpUrl`; no HTML-label or popper plugins for Cytoscape, labels via `data(label)` only, and no selectors built from titles; search highlighting by React elements, not string replace; the only `fetch` target is the constant rules path; all regexes linear-time (no nested quantifiers); route params validated as UUID before use; no analytics or network libraries; Vite dev server stays on localhost.
- **Code review additions:** grep the diff for the banned APIs above; confirm every URL render and write goes through `safeHttpUrl`; confirm every IndexedDB multi-store change is one transaction; confirm every new `console.error` passes only a static message and `err.name`; confirm each new dependency has its exact name checked, is pinned and is in the lockfile; confirm the map and allowed dependencies still hold (`safeUrl.ts` lives in `notes`).
- **Golden dataset and prompt edits:** not applicable (not AI-driven).

## Verdict Rationale

**Approve**: there are no Critical or High findings, and no Medium changes user flows or the structure of the test plan. The five Mediums are bounded implementation rules inside modules the design already has, plus one demo-CSP decision (E-1) that the user should confirm. If the user prefers the design document itself to carry E-1..E-3 before planning starts, treat this as **Request Changes** until they are applied; no finding would change.

## Resolution of proposed edits

User approved E-1, E-2 and, in place of E-3, a change to standard relative Markdown links in the export (R-010, D-8, D-17); M-3 and M-4 apply to it. Applied to `technical-design.md` and `feature-spec.md` on 2026-12-01.
