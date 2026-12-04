# Saved on Instagram — Technical Design

## TL;DR

- + New › **Saved on Instagram** opens a dialog. The user picks Instagram's "Saved, JSON" export (`.zip` or `saved_posts.json`).
- `src/capture/instagram/` reads it **in the browser** (fflate for zips, only two entries), validates every item and builds link drafts. Each draft has the fallback title, tags (author, collection) and one read-only `category:<name>` tag.
- One new store route, `POST /api/store/drafts/import`, inserts them **in one transaction**. It skips any URL already in a draft or note and returns `{ added, skipped }`.
- Schema: `draft.tags VARCHAR[]`. There is no new source and no category column; the category is a tag (D-2, D-4).
- No request to Instagram, no page-meta fetch, no AI. New ADR **0009**: import from the official export, never log in or scrape.

## MVP Scope

Designs R-001 to R-010 and R-100 of the approved spec, as amended below. Deferred: Claude-suggested categories, oEmbed captions, Feeds screen, micro-courses, bulk discard.

### Spec amendments (approved in the design grill, 2026-12-04)

```diff
- R-003 … one Inbox draft of source `instagram` …
+ R-003 … one Inbox link draft (source `link`, title already set, never fetched) …
- R-006 Each draft has a read-only category … Keep moves it onto the note.
+ R-006 Each draft has exactly one category, stored as the tag `category:<collection>` or `category:Uncategorised`.
+       It is shown read-only ("Category: Recipes") and hidden from the editable Tags field; Keep and tag edits preserve it.
- R-100 provenance line "From Instagram ＠author · reel · saved <date> · in “Collection”"
+ R-100 an instagram.com link draft shows "The caption isn't available from Instagram; add your own notes." (author, kind and date are in the title)
```

## Decision Log

| ID | Decision | Rejected | Why |
|----|----------|----------|-----|
| D-1 | Read Instagram's official data export; never log in, scrape or call Instagram | Login/scrape, Graph API | No API for saved items; terms, account risk, password storage. **ADR 0009** |
| D-2 | Imported items are `source: 'link'` drafts with `fetchStatus: 'done'` and the title set | New `'instagram'` source | `note.source` has a CHECK that DuckDB can't alter without rebuilding `note` (`server/store/schema.ts`) |
| D-3 | One batch route `POST /drafts/import`: server dedups and inserts in one transaction | `POST /drafts` per item | 5,000 requests and partial imports on failure; dedup must see notes too |
| D-4 | Category is a tag `category:<name>`; one per item | `category` column | User choice; keeps schema small. Prefix is reserved (D-8) |
| D-5 | `draft.tags VARCHAR[] DEFAULT []` added with `ALTER … IF NOT EXISTS` | Tags only at Keep | Drafts have no tags today; same migration pattern as `read` |
| D-6 | Zip read with **fflate 0.8.2** (`unzip` with `filter`), pinned exactly | Own reader on `DecompressionStream` | Tested library; filter decompresses only the two JSON entries. **ADR 0009** |
| D-7 | Parsing lives in `src/capture/instagram/`; UI in `src/ui/InstagramDialog.tsx` | New top-level module | capture already owns "turn an input into drafts"; no map change beyond capture → notes |
| D-8 | `category:` tags are shown read-only and stripped from what the user types in Tags; saves re-add the existing one | Let users edit it | User chose read-only. Helpers in `src/notes/category.ts` |
| D-9 | Title `＠<author> · <reel/post> · saved <d Mon>`, date `en-GB`, UTC | Locale date | Matches prototype v4 and stays stable across machines |
| D-10 | Limits: file ≤ 50 MB (checked before reading), each JSON entry ≤ 20 MB decompressed (fflate `unzipSync`, fixed-size buffer), ≤ 5,000 items, author ≤ 50 chars, collection ≤ 41 chars (build: tags are capped at 50 and lowercased by `noteFields.ts`, so tags are lowercased at import) | No caps | SC-001/SC-002 |
| D-11 | Accept only URLs whose host is `www.instagram.com` or `instagram.com`, https, path `/p/…`, `/reel/…` or `/tv/…`; normalised to `https://www.instagram.com/<kind>/<code>/` | Any URL | SC-002; normalising makes re-import dedup exact |
| D-12 | Items with a bad URL are counted as "skipped (not readable)" and the rest import; zero valid items → the "isn't an Instagram export" error | Fail whole file | One odd row shouldn't lose hundreds |

### Open questions

- Exact current shape of `saved_collections.json` — owner: build (T-002); the parser accepts the documented shape and ignores unknown fields.

## How It Works

The dialog checks the file's size, then hands it to `importInstagram(file)` in capture. That function reads `saved_posts.json` (and `saved_collections.json`) from the zip or the bare JSON, and parses the items into `{ url, kind, author, savedAt, collection? }`. It builds draft records and calls `notes.importDrafts(drafts)`, which posts them to the store server in one request. The server drops URLs already present and inserts the rest in one transaction. The dialog shows the result, closes on success, and the Inbox refreshes.

```mermaid
sequenceDiagram
    participant U as User
    participant D as InstagramDialog (ui)
    participant C as importInstagram (capture)
    participant N as notes.importDrafts
    participant S as store server
    U->>D: pick export.zip
    D->>D: size ≤ 50 MB?
    D->>C: importInstagram(file)
    C->>C: unzip 2 entries, parse, validate, build drafts
    C->>N: importDrafts(drafts)
    N->>S: POST /api/store/drafts/import
    S->>S: skip known URLs, insert rest (1 tx)
    S-->>D: { added, skipped }
    D-->>U: "6 added, 14 already here"
```

*Caption: primary path. Nothing leaves the machine except the localhost store request.*

## Changes by Layer

### Data model

| Table | Change | Type / default | Migration |
|-------|--------|----------------|-----------|
| `draft` | add `tags` | `VARCHAR[] DEFAULT []` | `ALTER TABLE draft ADD COLUMN IF NOT EXISTS tags VARCHAR[] DEFAULT []`; old rows read `[]` |
| `note_tag` | none | — | `category:Recipes` is an ordinary tag row |

TypeScript: `Draft.tags?: string[]` in `src/notes/types.ts` and `server/store/draftsStore.ts` (`draftOf` maps `null` to `[]`; `writeDraft` writes it).

Export JSON parsed (fake fixtures in `src/capture/instagram/fixtures/`):

```ts
// saved_posts.json
{ saved_saved_media: [{ title: "slowfoodsunday",
    string_map_data: { "Saved on": { href: "https://www.instagram.com/reel/Cx1/", timestamp: 1772582400 } } }] }
// saved_collections.json: entries with string_map_data.Name.value (a collection header) followed by
// its items (string_map_data["Added Time"/"Name"] with href) — parser groups items under the preceding header.
```

`kind`: `/reel/` → reel, `/p/` and `/tv/` → post.

### API contract — `POST /api/store/drafts/import`

- Request: `{ drafts: Draft[] }`, at most 5,000 entries. Each is a link draft with `ocrText ''`, `ocrStatus 'done'`, `fetchStatus 'done'`, `urls [href]`, `title`, `tags`.
- Server checks: an array of at most 5,000 drafts, each `source === 'link'` with exactly one https URL. Anything else → 400 `{ ok: false, message }`.
- In one transaction it reads the set of hrefs in `draft.urls` (all drafts) ∪ `note_url.href`, writes each draft whose URL isn't in that set (unread, D-1 of read-unread), and adds each written URL to the set so duplicates within the file collapse.
- Response: `{ ok: true, added: number, skipped: number }`. A full disk → the existing `StorageFull` shape.
- UI: success → toast "N added, M already here" (plus "K not readable" when D-12 skipped some); 400 or network → dialog error "Couldn't save the import. Nothing was added." (all or nothing).

### Backend (`server/store/`)

- `schema.ts`: the `ALTER` line.
- `draftsStore.ts`: `tags` in `SELECT_DRAFTS`, `draftOf`, `writeDraft`. Add `importDrafts(store, drafts)`, following `saveDraft`. `keepDraft` is unchanged (tags arrive in the edits).
- `routes.ts`: `route('POST', '/drafts/import', …)` with a `draftsOf(body)` validator beside `editsOf`.

### Frontend

- `src/capture/instagram/readExport.ts`: `readExport(file): Promise<ExportFiles | ExportError>`. A `.json` file is read as text; a zip is read with fflate `unzip`, whose filter accepts any path ending in `saved_posts.json` or `saved_collections.json` with `originalSize ≤ 20 MB`. No `saved_posts.json` → `{ ok: false, message: "This isn't an Instagram export. <name> has no saved_posts.json." }`.
- `src/capture/instagram/parseSaved.ts`: pure functions `parseSaved(json)`, `parseCollections(json)` and `toDraft(item, capturedAt)` (title D-9, tags `[author, collection?, 'category:' + (collection ?? 'Uncategorised')]`, D-10/D-11 checks).
- `src/capture/importInstagram.ts`: wires these together. It returns `{ ok, added, skipped, unreadable } | { ok: false, message }`, refuses more than 5,000 items, and is exported from `src/capture/index.ts`.
- `src/notes/drafts.ts`: `importDrafts(drafts)` → the route. `src/notes/category.ts`: `categoryOf(tags)`, `withoutCategory(tags)`, `keepCategory(oldTags, editedTags)`.
- `src/ui/NewMenu.tsx`: third item "Saved on Instagram" (generic `download` icon, no Instagram branding), opening `InstagramDialog`.
- `src/ui/InstagramDialog.tsx`: follows `UploadDialog.tsx`. It has the title "Import saved items from Instagram", the how-to text from v4, a file input (`accept=".zip,.json"`), a busy state, an error line (`role="alert"`) and the success toast.
- `useDraftForm.ts` / `DraftReview.tsx`: the Tags field starts from `withoutCategory(draft.tags).join(', ')`; Keep sends `keepCategory(draft.tags, typed)`. There's a read-only "Category: X" line, plus the R-100 hint when the URL host is instagram.com.
- `NoteAttributes.tsx`: the tag display and edit use the same helpers, and "Category: X" is shown read-only.

## Architecture Changes

`docs/architecture.md` diff (applied in build):

- capture row: "Upload validation, drafts, URL detection, **Instagram export import**"; ADRs `0008, 0009`.
- External boundaries: add "Instagram export file | Untrusted | 50 MB cap, two entries only, 20 MB each, URL allow-list, text rendering (ADR 0009)".
- New ADR: **0009 Saved Instagram items come from the official export** (D-1, D-6, D-10, D-11). It supersedes nothing.

## Security, Reliability, Performance

- SC-001: size checked before reading; the fflate filter skips everything else and caps decompressed size; at most 5,000 items. Server re-checks the count.
- SC-002: strings are trimmed and length-capped, URLs are allow-listed and normalised, everything is rendered as text (ADR 0006). The server re-validates the shape.
- SC-003: only two entries are decompressed; the file never leaves the browser; the store is localhost only (ADR 0008).
- Reliability: one transaction, all or nothing. Re-running is safe because of dedup.
- Performance: 5,000 inserts in one transaction runs locally; no target is set beyond "the UI shows busy until done".

## Testing Approach

- Unit (vitest): `parseSaved`/`toDraft` against fake fixtures (happy, no collection, bad URL, long strings, unknown fields); `readExport` with a zip built in the test by fflate `zipSync` (valid, no saved_posts, oversize entry); `category` helpers; `importDrafts` in `server/store` (dedup against drafts and notes, duplicates within the batch, 5,001 refused).
- E2E (playwright, `e2e/instagram-import.spec.ts`): import the fake zip → drafts with titles, tags and category; re-import → "0 added, N already here"; a non-export zip → the error; Keep → the note has the tags and category. Fixtures go in `e2e/fixtures/`, fake data only.

## Rollout

No flag; additive. The schema migration runs on store start.

## Source Control

| Field | Value |
|-------|-------|
| Branch | `claude/instagram-import-ac6d02` |
| Base | `main` |
| Pre-Implement Action | pending |
| Created At | pending — set by orchestrator |

| Repository | Reason |
|------------|--------|
| commonplace | capture, notes, ui, store server, e2e |

## Stacks in Scope

| Stack | Role | Language / framework | Why |
|-------|------|----------------------|-----|
| frontend | app + store server | TypeScript / React, Node | All changes are in `src/` and `server/store/` |
