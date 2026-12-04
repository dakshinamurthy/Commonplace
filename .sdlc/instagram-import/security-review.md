# Saved on Instagram — Security Review

## TL;DR

- **Verdict: Approve** after fixes. There were no Critical or High findings. One Medium (a zip bomb through repeated entries) and three Lows were found in the built code on `claude/instagram-import-ac6d02`, and all four are fixed test-first in this review.
- The feature's whole attack surface is **one untrusted file the user picks**, parsed in the browser, plus one new localhost store route. There's no network call to Instagram and no AI surface.
- Path traversal is **N/A**: zip entry names are only compared with two filenames, never used as paths or written to disk.
- This review ran **after build** (the review phase was skipped before planning), so its findings went straight into code and tests rather than into the plan.

```mermaid
flowchart LR
  subgraph Untrusted
    F[Instagram export file<br/>picked by user]
  end
  subgraph Browser["Browser (app origin)"]
    R[readExport<br/>fflate unzipSync] --> P[parseSaved / toDraft]
    P --> UI[React text rendering]
  end
  subgraph Local["Store server 127.0.0.1"]
    S[POST /api/store/drafts/import] --> DB[(DuckDB)]
  end
  F -- "F-1: size caps, first entry only" --> R
  P -- "F-2/F-3: names, dates, URL allow-list" --> S
  S -- "F-4: fresh ids, caps, dedup" --> DB
```

*Caption: trust zones; each crossing is labelled with its finding and mitigation.*

## Attack surface

| Entry point | Who can reach it | What it can affect |
|-------------|------------------|--------------------|
| File input in `InstagramDialog` | The local user (they choose the file, but the file's content is untrusted: it could be crafted or come from someone else) | Browser memory and CPU; the drafts created |
| `POST /api/store/drafts/import` | Local callers only: 127.0.0.1, a Host check, JSON content-type (ADR 0008) | The `draft` table |
| Rendered titles, tags and links | The user viewing them | Display only; React text, links via `SafeLink` (ADR 0006) |

## Assets and trust boundaries

| Data | Class | Crosses | Stored | Logged / to a model |
|------|-------|---------|--------|---------------------|
| Saved item links, authors, collections, dates | Personal / internal | File → browser → localhost store | DuckDB `draft`, then `note`/`note_tag` on Keep | No / No |
| The rest of the export (messages, media and so on) | Confidential | Never: not unpacked | Not stored | No / No |

## Threat assessment

| Category | Status | Evidence |
|----------|--------|----------|
| Resource exhaustion / decompression bomb (CWE-400, CWE-409) | **Gap → fixed (F-1)** | The filter accepted every `…/saved_posts.json`: a 41 KB zip unpacked 40 MB through 8 copies, so 1,000 copies could reach about 20 GB. An entry that understates its size is truncated by `unzipSync` (confirmed), but a truncated JSON was returned as `ok` with `saved: undefined`. |
| Path traversal (CWE-22) | N/A | `readExport.ts` compares entry names only; nothing is written to disk. Test: `../../etc/saved_posts.json` is read as data only. |
| Improper input validation of strings (CWE-20, CWE-116, CWE-176) | **Risk → fixed (F-2, F-3)** | An author or collection with `,` became several tags on Keep; U+202E and other format characters could spoof titles; a missing timestamp gave "saved 1 Jan" (1970) and NaN gave "saved Invalid Date". |
| URL handling / open redirect / SSRF (CWE-601, CWE-918) | Pass | `instagramUrl`: https only, exact host `instagram.com`/`www.instagram.com`, path `/p\|reel\|tv/<[A-Za-z0-9_-]{1,64}>`, rebuilt from parts (userinfo, query and fragment dropped). Imported drafts are never fetched by page-meta. |
| XSS (CWE-79) | Pass | All strings render as React text; links go through `SafeLink` (ADR 0006, `e2e/hostile-content.spec.ts`). |
| Mass assignment / record overwrite (CWE-915) | **Risk → fixed (F-4)** | The route kept the client's `id` and `writeDraft` is `INSERT OR REPLACE`, so a caller could overwrite an existing draft. |
| Unbounded fields (CWE-770) | **Risk → fixed (F-4)** | Server didn't cap title or tags; an oversized one would save as a draft that Keep then refuses. |
| CSRF / cross-origin writes (CWE-352) | Pass | The same store guards as every write: Host header, JSON content-type, 127.0.0.1 only. |
| Prototype pollution (CWE-1321) | Pass | `KINDS` lookup uses `Object.hasOwn`; tested with `/constructor/`. JSON is read only, never merged into objects. |
| Vulnerable / hallucinated dependency (CWE-1104) | Pass | `fflate@0.8.2` is pinned exactly, has a lockfile integrity hash, no dependencies, and is widely used. |
| Sensitive data exposure (CWE-200) | Pass | Only two entries are unpacked; nothing is uploaded or logged. |

## AI / LLM risk assessment

No AI surface: Claude-suggested categories were deferred (spec §10).

## Findings and mitigations

| ID | Severity | Ref | Finding | Mitigation (where / what) | Verified by |
|----|----------|-----|---------|----------------------------|-------------|
| F-1 | Medium | CWE-409, CWE-400 | A zip with many `saved_posts.json` copies was unpacked whole; a truncated entry returned `ok` with no data | `readExport.ts` `entryFilter()`: unpack only the **first** `saved_posts.json` and `saved_collections.json`, each ≤ 20 MB as declared; `unzipSync` caps each at its declared size; a non-JSON `saved_posts.json` is "not an export" | `readExport.test.ts` SEC-01 (×3) |
| F-2 | Low | CWE-116, CWE-176 | Commas split tags; bidi and control characters in titles and tags; a `:` in a collection made a second `category:` tag (code review #2) | `parseSaved.ts` `authorOf` keeps `[A-Za-z0-9._]` only; `collectionOf` removes `\p{C}`, commas and colons and collapses whitespace | `parseSaved.test.ts` SEC-02 |
| F-3 | Low | CWE-20 | Missing or invalid timestamps produced misleading titles | `savedAtOf`: 2010–2100 only, otherwise the title has no date | `parseSaved.test.ts` SEC-03 |
| F-4 | Low | CWE-915, CWE-770 | Client draft id trusted (overwrite); no caps on title or tags | `importDrafts.ts`: server assigns `crypto.randomUUID()`; title ≤ 200, ≤ 20 tags of ≤ 50 characters (the same caps as `noteFields.ts`) | `importDrafts.test.ts` SEC-04 (×2) |

Accepted, not fixed (Info, CWE-400): F-1 caps memory, not CPU. fflate 0.8.2's `unzipSync` inflates an entry's whole compressed stream even when its declared size is tiny, on the main thread. The code review measured about 2 s for a 1 MiB highly compressed zip, so a crafted file near the 50 MB cap could block the user's own tab for much longer: tens of seconds or more, not a moment. It's self-inflicted (the user picks the file), and there's no data loss or memory blow-up. Options if it matters later: reject extreme compressed-to-declared size ratios in `entryFilter`, stream with fflate's `Unzip` and a byte counter, or unzip in a worker (code review #1).

## Spec callout resolution

| Callout | Resolution |
|---------|------------|
| SC-001 Huge file / zip bomb | Resolved: F-1 plus the existing 50 MB and 5,000-item caps |
| SC-002 Untrusted strings shown and stored | Resolved: F-2, F-3, F-4, URL allow-list, text rendering |
| SC-003 Unrelated personal data in the export | Resolved: only two entries unpacked; nothing uploaded (Pass, CWE-200) |

## Hand-off notes

- **Test plan:** SEC-01 to SEC-04 added as unit tests (above). E2E-03 covers the non-export zip. No e2e is needed for the bomb, since the filter is a pure function.
- **Implement:** any future change to export reading must keep `entryFilter` (first match only, 20 MB) and `unzipSync` (not async `unzip`, whose size is only a hint for large entries).
- **Code review checklist:** new fields from the export pass through a sanitiser in `parseSaved.ts`; new store routes assign ids server-side.
- **Deferred:** if captions via oEmbed are added, that is a network call and needs its own review (SSRF, rate limits).
