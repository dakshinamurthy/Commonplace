# URL Notes: Technical Design

## TL;DR

- A link becomes a note. **+ New ▾** in the header opens **Upload** or **URL**, each in its own dialog (D-8). A URL draft is fetched at once through a same-origin endpoint, `GET /api/page-meta?url=`, which returns the page's title and summary (D-1, D-4).
- Drafts and notes gain `source: 'screenshot' | 'link'`, and `attachmentId` becomes optional. Old records read as `'screenshot'`; no database upgrade (D-2).
- A new module, `src/pagemeta/`, calls the endpoint; its server half, `server/pageMeta.ts`, is mounted into Vite's dev and preview servers. The CSP stays `connect-src 'self'` (D-1, D-3).
- Every link on a note or draft is a `LinkCard` with pencil and bin icons; the note's Edit and Delete become icons (R-007, R-008, D-5).
- Failure is never a dead end: no endpoint (static host, demo), an http link, or a site that refuses all open the draft with "Couldn't get this page's title. Type it yourself." (R-005, D-6, D-9).
- **Builds on** `feature/delete-and-urls` (note delete, link remove, `findUrls`) and `feature/personal-ui` (tokens). Both merge first.

**MVP scope:** R-001 to R-012 of `feature-spec.md` (sha256 pinned in `progress.yaml`), shaped by signed-off prototype v6.

## Decision Log

| ID | Decision | Rejected | Why |
|----|----------|----------|-----|
| D-1 | Fetch in a same-origin endpoint `GET /api/page-meta`, mounted in `vite` dev and preview; amends ADR 0001 | Local helper process; third-party metadata service | Nothing extra to start; CSP unchanged; no third party sees the URLs (R-009) |
| D-2 | `source: 'screenshot' \| 'link'` on `Draft` and `Note`; `attachmentId` optional; missing `source` reads as `'screenshot'` | Infer from `attachmentId` | Explicit; old records work without a DB version bump |
| D-3 | New module `src/pagemeta/` (client), used by `capture`; handler in `server/pageMeta.ts` | Put fetching in `capture` | One concept per module; `capture` stays about drafts |
| D-4 | Title: `og:title` then `<title>`; summary: `og:description` then `meta[name=description]`; YouTube via its public oEmbed; plain text; no new dependency | An HTML parser library | The `<head>` is all that is read; a single linear pattern, as in `detectUrls.ts` |
| D-5 | Inline SVG pencil and bin (Lucide shapes, ISC) in `src/ui/Icon.tsx` | `lucide-react` dependency | Two icons; no dependency; `style-src 'self'` holds |
| D-6 | Demo: no endpoint, so URL drafts open with the R-005 message; Upload stays disabled | Demo-only fetch path | No special code; the failure path covers it |
| D-7 | Duplicate link: warn only, exact match after `safeHttpUrl`; wins over the text-overlap hint | Refuse duplicates | A second note about the same link can be deliberate |
| D-8 | **+ New ▾** in `App.tsx`'s header on every screen; the Inbox upload box is removed; tabs are Inbox and Notes | Keep the upload box in the Inbox | User feedback v2–v4: isolated flows |
| D-9 | http links are saved, never fetched; the endpoint refuses non-https | Fetch http too | User: https only |
| D-11 | Inbox as a grid of draft cards with a split view on open (prototype v7, R-013); `Inbox.tsx` renders `DraftGrid` or `DraftSplit`; the open draft is local state, closed by ✕ or Escape; the Inbox upload box goes with T-006 | Keep the side list | User feedback during build, signed off in v7 |
| D-10 | Link note export: no image; the link at the top of the body; front matter keeps its four keys, `source` being the link. *Amended at build (T-007, 2026-12-03): the original `source: link` and `url:` keys would break M-3 (exactly four keys) and reuse `source` for a different meaning* | Export like a screenshot note; add `kind` and `url` keys | No image exists; the link is the content; M-3 holds |

**Open questions:** none. **Accepted risk:** RK-4, an https link to a private address is fetched (spec §9).

## How It Works

The user picks **+ New › URL**, pastes a link and presses Add. `capture.addLink` checks it (http(s), not a home page), stores a `link` draft with an empty title, and opens it. For an https link it then asks `pagemeta.fetchPageMeta`, which calls the app's own `/api/page-meta`. The server handler fetches the page, reads its `<head>` and returns `{ title, summary }`. The draft is updated in place if it still exists, and the review shows the filled fields. Keep turns it into a `link` note with no attachment.

```mermaid
flowchart LR
    U[User] --> NM[ui: NewMenu] --> CAP[capture.addLink]
    CAP --> N[(notes: drafts)]
    CAP --> PM[pagemeta.fetchPageMeta] --> EP[/api/page-meta, server/pageMeta.ts/] --> WEB[(the link's site, https)]
```

*Caption: context. Everything left of `/api/page-meta` runs in the browser; the endpoint runs in the Vite dev or preview server.*

```mermaid
sequenceDiagram
    participant UI as ui
    participant C as capture
    participant P as pagemeta
    participant S as /api/page-meta
    participant W as site
    UI->>C: addLink(url)
    C-->>UI: draft (source link, title "")
    C->>P: fetchPageMeta(url)
    P->>S: GET ?url=
    S->>W: GET url (https only)
    W-->>S: HTML
    S-->>P: 200 {title, summary} | 4xx/5xx {error}
    P-->>C: ok + text | failed
    C->>C: updateDraftIfExists(title, text) or mark failed
    C-->>UI: draft changed
```

*Caption: the primary sequence; a failure at any step ends in "Couldn't get this page's title".*

## Changes by Layer

### Data model (`src/notes/types.ts`)

```ts
type Source = 'screenshot' | 'link'
type Draft = { id; source?: Source; attachmentId?: string; ocrText; urls; ocrStatus; capturedAt; fetchStatus?: 'pending' | 'done' | 'failed' }
type Note  = { id; source?: Source; attachmentId?: string; title; text; tags; urls; capturedAt; updatedAt }
```

- `source` absent means `'screenshot'` (`sourceOf(record)` helper in `notes`). A `link` draft or note has `urls: [theLink]` and no `attachmentId`.
- `fetchStatus` only on link drafts; `'pending'` while the fetch runs.
- No new store; `DB_VERSION` stays 1.

### Server: `server/pageMeta.ts` (new)

`GET /api/page-meta?url=<encoded>`

| Response | When | UI shows |
|----------|------|----------|
| `200 {"title": string, "summary": string}` | Page read; either may be `""` | Fills the fields |
| `400 {"error": "https-only"}` | Not an https URL | R-005 message |
| `502 {"error": "unreadable"}` | Network error, non-2xx, not HTML, no title found | R-005 message |

- YouTube (`youtube.com/watch`, `youtu.be`): `https://www.youtube.com/oembed?url=…&format=json`; title = `title`, summary = `by <author_name>`.
- Otherwise fetch the page, read up to `</head>`, decode entities, strip tags, collapse whitespace.
- Mounted by a small Vite plugin in `vite.config.ts` using `configureServer` and `configurePreviewServer`; not in `vite.demo.config.ts`.

### `src/pagemeta/` (new module)

- `fetchPageMeta(url): Promise<{ ok: true; title: string; summary: string } | { ok: false }>`; calls `/api/page-meta`; any failure, including a missing endpoint, is `{ ok: false }` and is logged with `logFailure`'s pattern (no URL in logs).
- Uses nothing else in `src/`.

### `src/capture/`

- `addLink(raw): Promise<{ ok: true; draftId } | { ok: false; message }>`: trims, `safeHttpUrl`, refuses home pages (reuses `isHomePage`, now exported from `detectUrls.ts`), saves a `link` draft, then for https starts `fetchPageMeta` and writes the result with `updateDraftIfExists` (title, text, `fetchStatus`). Messages are the spec's R-003 text.
- `addImage` unchanged except it sets `source: 'screenshot'`.

### `src/notes/`

- `saveDraft(draft, attachment?)`: attachment optional.
- `keepPrepared`: reads the image only when `attachmentId` is set; copies `source`.
- `discardDraft`, `deleteNote`: delete the attachment only when there is one.
- `isDuplicateLink(url, notes)` for D-7, beside `findRepeated` in `src/related/repeated.ts` (it is scoring, so it belongs to `related`).

### `src/ui/`

| File | Change |
|------|--------|
| `App.tsx` | Header gains `<NewMenu />`; notice text R-009 |
| `NewMenu.tsx` (new) | Menu button + two `<dialog>`s: `UploadDialog` (choose, drop, paste image; reuses `useUpload`) and `UrlDialog` (`addLink`); errors in the dialog; Cancel adds nothing |
| `inbox/Inbox.tsx` | Upload box removed; lists drafts and shows the review |
| `inbox/DraftReview.tsx` | Link draft: `LinkCard`, fetch status line, no image; screenshot draft: links as `LinkCard`s |
| `LinkCard.tsx` (new) | Site initial, host, `SafeLink`, pencil (edit in place: Save, Cancel, Enter, Escape) and bin; `onChange`/`onRemove` props |
| `Icon.tsx` (new) | `pencil`, `trash` inline SVG, `aria-hidden` |
| `notes/NoteView.tsx` | Title row with icon Edit and Delete (`aria-label`s); links as `LinkCard`s using `updateNote`/`removeUrl`; no image for link notes |
| `inbox/DemoInbox.tsx` | Upload stays disabled inside `UploadDialog` in the demo |
| `app.css` | `.link-card`, `.icon-button`, dialog and menu styles on the tokens |

### `src/export/buildExport.ts`

Link notes: front matter unchanged (four keys; `source` is the link); no image; body starts with `[<host>](<link>)` (D-10 as amended).

### Docs

README privacy wording (R-009) and "Deploying": a static host serves no `/api/page-meta`, so links are not fetched there.

## Architecture Changes

`docs/architecture.md`:
- Modules: add `pagemeta | src/pagemeta/ | Asks the app's page-meta endpoint for a link's title and summary | 0007`.
- Allowed dependencies: `capture` may use `ocr, notes, pagemeta`; `pagemeta` uses nothing in `src/`.
- External boundaries: Network becomes "the app's own `/api/page-meta`; the endpoint reaches https sites only".

ADRs: **0007** "Link titles are fetched by a same-origin endpoint" (D-1, D-4, D-9), which **amends 0001** (no data server; one optional same-origin endpoint).

## Security, Reliability, Performance (MVP)

- Fetched title and summary are untrusted and rendered as text (ADR 0006); `LinkCard` links go through `SafeLink`.
- https only, enforced in the endpoint (D-9). RK-4 accepted by the user.
- A fetch that never answers leaves the draft at "Getting the title and summary…" with every field editable, so it does not block Keep.
- The CSP is unchanged.

## Testing Approach

- Unit: `addLink` (valid, http, home page, not a link), `isHomePage`, `keepDraft`/`deleteNote`/`discardDraft` without an attachment, old records without `source`, `isDuplicateLink`, export of a link note, the head parser on fixtures (og tags, `<title>` only, entities, none).
- Server: the handler with a stubbed `fetch` (200, 400, 502, YouTube oEmbed).
- E2E (dev and preview, with a stubbed endpoint route): R-001 to R-012, including failure (R-005), link cards (edit, delete, refuse bad address), icon buttons, the demo (D-6).

## Rollout

Merge `feature/delete-and-urls` and `feature/personal-ui` first, then rebase this branch. No data migration.

## Source Control

| Repository | Branch | Base | Action | Why |
|------------|--------|------|--------|-----|
| dakshinamurthy/Commonplace | `feature/url-notes` | `main` | build here | The only repository |

## Stacks in Scope

`frontend` (TypeScript, React, Vite, Vitest). The endpoint is a Vite server plugin in the same stack.
