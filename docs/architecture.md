# Commonplace Architecture

## TL;DR

Commonplace is a browser-only app (ADR 0001): it turns screenshots into searchable, linked notes. (Worth watching? and its `rules` module are out of this version; see ADR 0005.) Everything lives in IndexedDB in the user's browser (ADR 0003). There is no server.

## Modules

| Module | Path | Owns | ADRs |
|--------|------|------|------|
| ui | `src/ui/` | Screens (Inbox, Notes, Graph), routing, rendering as text | 0002, 0006 |
| capture | `src/capture/` | Upload validation, drafts, URL detection | 0003 |
| ocr | `src/ocr/` | The Tesseract worker | 0004 |
| notes | `src/notes/` | Notes, links, backlinks, settings, delete-all; all storage access | 0003 |
| search | `src/search/` | Full-text index | — |
| related | `src/related/` | Related-note and repeated-idea scoring | — |
| pagemeta | `src/pagemeta/` | Asks the app's `/api/page-meta` for a link's title and summary | 0007 |

## Allowed dependencies

| From | May use |
|------|---------|
| ui | capture, notes, search, related |
| capture | ocr, notes, pagemeta |
| search, related | notes (types and read functions) |
| notes, ocr, pagemeta | nothing in `src/` |

Anything not listed is not allowed.

## Data flow

```mermaid
flowchart LR
    U[User] --> UI[ui]
    UI --> CAP[capture] --> OCR[ocr]
    CAP --> N[notes] --> DB[(IndexedDB)]
    UI --> N
    UI --> S[search] --> N
    UI --> R[related] --> N
```

*Caption: the main paths; arrows are the allowed dependencies.*

## Data stores

| Store | Holds | Written by |
|-------|-------|------------|
| IndexedDB `drafts` | Captures awaiting review | capture |
| IndexedDB `notes` | Kept notes and their findings | notes |
| IndexedDB `links` | Note-to-note links (backlinks derived) | notes |
| IndexedDB `attachments` | Original images | capture, notes |

## External boundaries

| Boundary | Trust | Handling |
|----------|-------|----------|
| Uploaded files | Untrusted | Magic-byte type check, 10 MB cap |
| OCR text, note text, URLs | Untrusted | Rendered as text; http(s) links only (ADR 0006) |
| Network | The app's own `/api/page-meta` only | CSP `connect-src 'self'`; the endpoint fetches https pages (ADR 0007) |
