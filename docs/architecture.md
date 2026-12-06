# Commonplace Architecture

## TL;DR

Commonplace is a browser app with a local store server (ADR 0001, 0008): it turns screenshots into searchable, linked notes. (Worth watching? and its `rules` module are out of this version; see ADR 0005.) Notes, links and images live in a local DuckDB file behind `server/store/`, reached at `/api/store` (ADR 0008). IndexedDB is only read once, to import older notes.

## Modules

| Module | Path | Owns | ADRs |
|--------|------|------|------|
| ui | `src/ui/` | Screens (You, Discover, Graph, Recipes, Repos), routing, rendering as text | 0002, 0006 |
| capture | `src/capture/` | Upload validation, drafts, URL detection, Instagram export import | 0008, 0009 |
| ocr | `src/ocr/` | The Tesseract worker | 0004 |
| notes | `src/notes/` | Notes, links, backlinks, settings, delete-all; all storage access, through `/api/store` | 0008 |
| search | `src/search/` | Full-text index | — |
| related | `src/related/` | Related-note and repeated-idea scoring | — |
| folder | `src/folder/` | Folder watch: + → Folder chooses the folder; on Sync, images land in the inbox as screenshot drafts read by OCR (the upload's path), markdown becomes unread notes | 0008 |
| pagemeta | `src/pagemeta/` | Asks the app's `/api/page-meta` for a link's title and summary | 0007 |
| recipes | `src/recipes/` | A recipe's pipeline (steps, inputs, runs) as data, and the calls to `/api/recipes` | — |
| recipes server | `server/recipes/` | `/api/recipes`, a Vite plugin beside page-meta, and `scheduled.ts`, the entry launchd starts for a scheduled run with Commonplace closed (it runs to the first asking pipe and exits): turns steps or a screenshot into a pipeline and runs its pipes through the local `claude` CLI, each locked down to its kind's browser tools (a `prompt` pipe gets none), and pauses a run on disk at an asking pipe until Allow once resumes it in any process; keeps recipes, runs and documents as files under `~/.commonplace` (`COMMONPLACE_HOME`), not in the DuckDB store; writes one LaunchAgent per scheduled recipe (`launchd.ts`) | 0010, 0011 |
| pdf | `src/pdf/` | Upload, read, ask, part blocks: a PDF note's converted parts and questions about them, through the store's PDF routes | 0012 |
| pdf server | `server/pdf/` | Docling runner, conversion queue, PDF notes, Ask Claude | 0012 |
| repos | `src/repos/` | Repo names, the answer shape, and the calls to `/api/repos` | 0014 |
| repos server | `server/repos/` | `/api/repos`, a Vite plugin beside recipes: clones followed repos under `~/.commonplace/repos`, indexes their text into the chunk index `index.duckdb` (DuckDB with full-text search), and answers questions through the local `claude` CLI from retrieved chunks, with no tools | 0013, 0014 |
| store server | `server/store/` | The DuckDB file: schema, transactions, the `/api/store` routes, the one-time import; classifies each screenshot draft's text with the local `claude` CLI (type, prompts, title, tags) in an in-memory queue, one at a time (`classify*.ts`), and drops a draft Claude marks unsafe | 0008, 0015 |

## Allowed dependencies

| From | May use |
|------|---------|
| ui | capture, folder, notes, pdf, search, related, recipes, repos |
| capture | ocr, notes, pagemeta |
| folder | capture (URL finding, image checks, OCR), notes, pdf |
| pdf | notes (through its index) |
| search, related | notes (types and read functions) |
| notes, ocr, pagemeta | nothing in `src/` (notes calls the store server over `/api/store`) |
| store server | pdf server; nothing in `src/` |
| pdf server | store server (`database`, `notesStore`, `claude`, `requestError`); nothing in `src/` |
| recipes | nothing in `src/` (calls the recipes server over `/api/recipes`) |
| recipes server | `src/recipes/` (pipeline types and parsing only); nothing else in `src/`, and not the store server |
| repos | nothing in `src/` (calls the repos server over `/api/repos`) |
| repos server | `src/repos/`; from the recipes server only `server/recipes/claude.ts`, `sameOrigin` and `withoutTag` (`server/recipes/prompts.ts`); not the store server |

Anything not listed is not allowed.

## Data flow

```mermaid
flowchart LR
    U[User] --> UI[ui]
    UI --> CAP[capture] --> OCR[ocr]
    CAP --> N[notes] --> ST[store server] --> DB[(DuckDB)]
    UI --> N
    UI --> P[pdf] --> N
    ST --> PS[pdf server]
    UI --> S[search] --> N
    UI --> R[related] --> N
```

*Caption: the main paths; arrows are the allowed dependencies.*

## Data stores

| Store | Holds | Written by |
|-------|-------|------------|
| DuckDB `draft` | Captures awaiting review, with Claude's classification, prompts, title and tags, or the tags an imported item arrived with | store server, for capture |
| DuckDB `note`, `note_url`, `note_tag`, `url`, `tag` | Kept notes, their URLs and tags; a screenshot note keeps its classification and, when kept as prompts, its prompts | store server, for notes |
| DuckDB `note_link` | Note-to-note links (backlinks derived) | store server, for notes |
| DuckDB `attachment` | Original images | store server, for capture and notes |
| DuckDB `pdf_document` | A PDF note's file name, status, page count and converted parts | pdf server, for pdf |
| DuckDB `meta` | When the browser import ran | store server |
| DuckDB `folder_file` | Every folder file already read, with the draft or note it became (NULL when it was ignored or discarded), so Sync never reads it twice; kept by Delete all | store server, for folder |
| IndexedDB `commonplace-folder` | The chosen folder's handle (a pointer, not note data) | folder |
| IndexedDB `commonplace` | Notes from before 0008; read once by the import | nothing (read only) |
| Files under `~/.commonplace` | Recipes, their runs and the documents given to them (a resume, say); not in DuckDB. Delete all removes them after emptying the store | recipes server |
| DuckDB `index.duckdb`: `repo`, `chunk`, `chunk_call` + `fts` index | Followed repos (status, size, chunk count) and their chunks, in `~/.commonplace/repos/index.duckdb`, a file of its own beside the clones (ADR 0013); `fts` is downloaded once into `~/.duckdb` | repos server |
| launchd LaunchAgents | `~/Library/LaunchAgents/com.commonplace.recipe.<uuid>.plist`, one per recipe whose schedule is on; written and removed only by the recipes server (`COMMONPLACE_LAUNCH_AGENTS` in tests); deleting the recipe, or Delete all, removes them before the files | recipes server |
| `.venv/`, `.models/` (repo root, git-ignored, ~670 MB of models) | Docling's pinned Python packages; its models and tokenizer, checked against `server/pdf/SHA256SUMS`, and `.setup-complete`, the marker the store requires before it accepts a PDF. No user data | `scripts/pdf-setup.mjs` (`npm run pdf:setup`); read by pdf server (ADR 0012) |

## External boundaries

| Boundary | Trust | Handling |
|----------|-------|----------|
| Claude's classification | Untrusted | Only OCR text (≤4000 chars) is sent, on stdin inside a per-run <UNTRUSTED_TEXT_nonce>, with no tools and the recipes' lockdown flags, 30 s; the answer is schema-checked, prompts must appear in the text, and only the server writes it; `ignored` deletes the new draft and its image, never a note or the source file (ADR 0015) |
| PDF parts to Claude | Untrusted: PDF text and the question | Only matching parts (≤4, each ≤20,000 chars, none when nothing matches), escaped as content in `<part>`/`<question>`, instructions in `--system-prompt`; no tools, locked-down runner, one Ask at a time per note; answer checked (≤4,000 chars, cited parts ⊆ sent) and rendered as text (pdf-ingest D-16, D-17, D-21) |
| Folder files | Untrusted | Images pass the upload checks; markdown is stored and rendered as text (ADR 0006) |
| Docling | Untrusted: the PDF | Untrusted PDF parsed by a pinned local Python child process, no shell, minimal environment (`PATH`, `HOME`, repo-local `HF_HOME`, `HF_HUB_OFFLINE=1`), offline, 1-hour timeout; packages from the reviewed manifest and `pip-audit`ed, models checked against `server/pdf/SHA256SUMS` (ADR 0012) |
| Uploaded files | Untrusted | Images: magic bytes, 10 MB cap. PDFs: `%PDF-`, no size limit, streamed to a temp file |
| Instagram export file | Untrusted | Read in the browser only; 50 MB cap, only `saved_posts.json` and `saved_collections.json` unpacked (20 MB each), 5,000 items, instagram.com post/reel links only, rendered as text (ADR 0009) |
| OCR text, note text, URLs | Untrusted | Rendered as text; http(s) links only (ADR 0006) |
| Store server | Local only: Host must be localhost; Origin, when sent, must match Host; Sec-Fetch-Site not cross-site or same-site; writes are JSON, or `application/pdf` with `x-file-name` on `/pdfs`; Vite `cors: false` in dev and preview | 127.0.0.1 only (ADR 0008) |
| Network | The app's own `/api/page-meta`, `/api/store` and `/api/recipes` | CSP `connect-src 'self'`; the endpoint fetches https pages (ADR 0007) |
| Recipe runs | Untrusted: steps, screenshots, pages and earlier output drive Claude Code in the user's signed-in browser | Tools: Claude in Chrome by pipe kind + Read on the recipe's own document files only (no `--add-dir`), every offered tool checked as the step runs; changing pipes forced to `asks` by the classifier and wait for an informed Allow once, also when scheduled (a scheduled run never answers); never passwords or codes (ADR 0011). Code-reviewed and security-reviewed (`.sdlc/recipe-generator/`) |
