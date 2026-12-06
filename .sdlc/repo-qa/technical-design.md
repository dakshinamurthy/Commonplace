# Repo QA — Technical Design

| Field | Value |
|:------|:------|
| **Author / Reviewers** | BoB with the user / the user; review model `claude-sonnet-5-5` |
| **Issue** | [#33](https://github.com/dakshinamurthy/Commonplace/issues/33); PR [#38](https://github.com/dakshinamurthy/Commonplace/pull/38) |
| **Status** | In review |
| **Feature flag** | None (the helper exists only where Commonplace runs locally, like recipes) |

## TL;DR

- The kept spike lets Claude Code read a followed repo with Read, Grep and Glob. This design replaces that, per the user's definition of done: **Commonplace reads the repo's code and docs, chunks them and stores the chunks in DuckDB; Claude answers only from chunks it is given, with no tools at all.**
- Code is chunked by AST with tree-sitter (JS, TS/TSX, Python, Go, Rust, Java), docs by headings, other text by lines. Chunks live in their own DuckDB file, `~/.commonplace/repos/index.duckdb`, searched with DuckDB's full-text search (BM25).
- A question takes the top 8 chunks plus the chunks defining what they call, up to 24 chunks or 60,000 characters, wrapped as untrusted data. Citations must fall inside those chunks.
- Indexing runs in the background after the clone; a card is *indexing*, *ready* or *failed*. Nothing from a followed repo is ever run: it is cloned with hooks off and only read as text.
- What stays as built: follow, refusals, Refresh, Unfollow, the v5 trace view, the streamed tool-list check (now: no tools but StructuredOutput).

## MVP Scope

| In the MVP | Deferred (not in MVP) |
|------------|-----------------------|
| Background indexing on follow and Refresh, with indexing / ready / failed on the card | Incremental re-index of changed files only: a full re-index is fast enough for ≤ 200 MB |
| AST chunks for six languages; headings for docs; lines for other text | More grammars; embeddings or semantic search (no embedding model in the app) |
| BM25 retrieval plus one hop of called functions | Letting Claude ask for more chunks mid-answer (would need a tool) |
| Citation check against the chunks given | Saving answers as notes; several repos per question (spec Deferred) |

## Decision Log

D-1 to D-4 were the user's answers to design's first questions; D-5 to D-14 came from the grill (`progress.yaml` › `phases.design`).

| # | Decision | Chosen | Rejected alternative | Why |
|---|----------|--------|----------------------|-----|
| D-1 | How Claude reads the repo | Only the retrieved chunks, in the prompt; `claude -p --tools ""` | Chunks plus Read/Grep/Glob (as built) | User's DoD: read, chunk, store; no tool can open a file, so R-007's folder limit holds by construction, not by CLI behaviour (closes most of SC-003) |
| D-2 | Where chunks live | `~/.commonplace/repos/index.duckdb`, opened by the repos helper | Tables in the notes store (`data/commonplace.duckdb`) | Notes DB stays notes only; Delete all data already removes `~/.commonplace` (`server/recipes/store.ts` `deleteAll`) |
| D-3 | Search | DuckDB `fts` extension, BM25 over chunk text, symbol and file path | Plain SQL word counts; embeddings | User's choice; ranking quality |
| D-4 | Chunking | Code by AST, docs by headings | Code by lines | User: "code using asst, docs by headings." |
| D-5 | `fts` install | `INSTALL fts` once (signed binary from extensions.duckdb.org into `~/.duckdb`); if it can't load, indexing fails with a clear message | Silent fallback to SQL matching | No silent quality drop; DuckDB verifies extension signatures by default |
| D-6 | AST parser | `web-tree-sitter` with the official grammar `.wasm` files for JavaScript, TypeScript, TSX, Python, Go, Rust, Java | TypeScript compiler API (JS/TS only) | User wants many languages; wasm parsers run no repo code and need no native build |
| D-7 | Chunks per question | Top 8 by BM25, then chunks defining names those 8 call (same repo), up to 24 chunks or 60,000 characters. *Deviation 2026-12-06 (C-5 gap, run 2026-12-06T09-21Z-b66ea3):* also packaging files (pyproject.toml, setup.cfg, setup.py, package.json; ≤ 3 chunks) when the question asks about versions, install, dependencies or requirements, and ≤ 2 lines chunks in a chosen chunk's file declaring a constant that chunk names and a question word matches; both go before the hop's tail, inside the same budget. *Deviation 2026-12-06 (C-6 gap, GD-022):* the hop follows calls 4 levels and its tail is ordered by question words a definition holds or leads to, each kept definition preceded by the hop chunk that calls it, so the first level's leaf helpers no longer spend the budget before `#run → #retry → #fetch`; the 24-chunk / 60,000-character budget is unchanged | Top 12 only | Lets a trace follow calls; the budget also caps tokens (SC-005) |
| D-8 | When indexing runs | In the background after clone and after Refresh; Ask needs *ready* | Inside the follow request | User's choice; the follow dialog still waits for the clone, so refusals show there |
| D-9 | Size check | While git runs: the scratch folder is watched every ~1 s (disk blocks and file count, ≤ 200 MB and ~100k files) and git is killed past either; a refused Refresh resets to the old commit | After cloning only (the spike) | Security F-2: a small pack can expand to many GB before an after-clone check; the user adopted F-2 on 2026-12-05, superseding their earlier "keep the check after cloning" |
| D-10 | No matching chunk | Answer "Nothing in this repo matches those words. Try other words." without running Claude | Run Claude with no chunks | No tokens spent on nothing (GD-003) |
| D-11 | Citation check | File and lines must overlap a chunk in this question's prompt; code shown comes from that chunk | Any file in the copy (as built) | The answer can only be about what Claude was shown |
| D-12 | Files indexed | Text ≤ 1 MB; skip `.git`, `node_modules`, `vendor`, `dist`, `build`, `out`, `target`, `coverage`, lockfiles, `*.min.js`, any file with a NUL byte | Docs and six languages only | Config, scripts and other languages still answerable by lines |
| D-13 | Interrupted indexing | At helper start, a repo left *indexing* becomes *failed* ("Indexing stopped. Press Refresh."); nothing runs by itself | Resume at start-up | No work starts unasked |
| D-14 | Prompt wrapping | Chunks inside one `<UNTRUSTED_REPO>` block, the tag stripped from repo text first (`withoutTag`, `server/recipes/prompts.ts`) | No wrapper | Same pattern as recipes (review R-1) |
| D-15 | Repo list source | The `repo` table in `index.duckdb` (status, pulled at, size); the clone folder is the copy | `commonplace-pulled.json` in `.git` (as built) | One record for status and list |
| D-16 | Index file held by another process | Routes answer 503 `index-busy`; the tab says Repos are open in another Commonplace | Wait or retry | DuckDB allows one writer per file; `vite` and `vite preview` together would collide |
| D-17 | Shared runner | Repos server may use `server/recipes/claude.ts` (`claudeCli`, `readStepAnswer`, `watchStepTools`) and `sameOrigin` | Move them to `server/shared/` | User's choice; no recipe file changes |

### Open Questions

| # | Question | Owner | Blocks |
|---|----------|-------|--------|
| Q-1 | Do the grammar packages' native install scripts run in `npm ci`, and must they? Only their `.wasm` is used. | `security` | the dependency task |
| Q-2 | Does `INSTALL fts` work on the CI runner (network to extensions.duckdb.org)? | `build` | e2e in CI |

## How It Works

Follow clones as built, then writes a `repo` row as *indexing* and returns; the card shows "Indexing…". In the background the indexer walks the copy, keeps the files D-12 allows, chunks each one (tree-sitter for six languages, headings for Markdown, lines otherwise), writes the chunks and the names each chunk calls, rebuilds the full-text index, and marks the repo *ready*. Ask searches that repo's chunks with BM25, adds the chunks that define what the top ones call, and runs `claude -p` with those chunks in the prompt and no tools. The answer's citations are checked against the chunks given, and the v5 trace view shows it.

```mermaid
flowchart LR
    UI[Repos tab / + New › Repo] -->|/api/repos| H[repos helper, Vite plugin]
    H -->|clone, fetch| G[git: no user config, hooks off]
    G --> C[(~/.commonplace/repos/owner/name)]
    H -->|read as text, tree-sitter wasm| I[indexer]
    I --> D[(index.duckdb: repo, chunk, chunk_call + fts)]
    H -->|chunks in prompt, --tools ''| CL[claude -p]
```

*Caption: system context. Nothing from the copy is executed: git clones it, the indexer only reads its bytes.*

```mermaid
sequenceDiagram
    participant U as You
    participant H as repos helper
    participant D as index.duckdb
    participant C as claude -p
    U->>H: POST /api/repos/:owner/:name/ask {question}
    H->>D: status = ready?
    H->>D: top 8 by BM25 for this repo, + chunks defining their calls (≤ 24 / 60K chars)
    alt no chunk matches
        H-->>U: 422 no-match
    else
        H->>C: question + <UNTRUSTED_REPO> chunks, --tools "" --json-schema
        C-->>H: stream: init (StructuredOutput only), result
        H->>H: check tools; check each citation overlaps a given chunk
        H-->>U: 200 answer (trace or sources)
    end
```

*Caption: the primary sequence, a question to a ready repo.*

```mermaid
stateDiagram-v2
    [*] --> indexing: follow (clone ok) / Refresh
    indexing --> ready: chunks written, fts rebuilt
    indexing --> failed: error, fts unavailable, or helper stopped (D-13)
    ready --> indexing: Refresh
    failed --> indexing: Refresh
    ready --> [*]: Unfollow
    failed --> [*]: Unfollow
```

*Caption: a repo's index states; Ask works only in ready, Refresh is refused while indexing.*

## Changes by Layer

### Data model

New DuckDB file `~/.commonplace/repos/index.duckdb` (`COMMONPLACE_HOME` in tests), schema applied on open:

| Table | Column | Type | Default / rule |
|-------|--------|------|----------------|
| `repo` | `id` | VARCHAR PK | `owner/name`, lowercase (`parseRepoName`) |
| | `status` | VARCHAR | `indexing` \| `ready` \| `failed` |
| | `pulled_at` | TIMESTAMP | set on clone and Refresh |
| | `size_bytes` | BIGINT | from the clone's size check |
| | `files`, `chunks` | INTEGER | 0 |
| | `error` | VARCHAR NULL | `fts-unavailable` \| `interrupted` \| `failed`; null unless failed |
| `chunk` | `id` | BIGINT PK | from sequence `chunk_id` |
| | `repo_id` | VARCHAR | → `repo.id`; deleted with the repo |
| | `file` | VARCHAR | path relative to the repo root, `/`-separated |
| | `start_line`, `end_line` | INTEGER | 1-based, inclusive |
| | `kind` | VARCHAR | `function` \| `method` \| `class` \| `section` \| `lines` |
| | `symbol` | VARCHAR NULL | the function, class or heading name |
| | `language` | VARCHAR | `javascript`, `typescript`, `tsx`, `python`, `go`, `rust`, `java`, `markdown`, `text` |
| | `text` | VARCHAR | ≤ 6,000 characters; longer nodes split by lines |
| `chunk_call` | `chunk_id`, `name` | BIGINT, VARCHAR | identifiers the chunk calls (tree-sitter call nodes) |

Full-text index: `PRAGMA create_fts_index('chunk', 'id', 'text', 'symbol', 'file', overwrite = 1)` after each repo's chunks change. Searches filter `repo_id`, so one repo's question never sees another's chunks. Migration: none (new file); the spike's `commonplace-pulled.json` is no longer read, so a repo followed by the spike shows once as *failed* ("Press Refresh") — only the developer's machine has any.

### API contracts

All behind the same-origin check, as built. Changes from PR #38 in **bold**.

| Route | Request | Response | Errors → what the UI shows |
|-------|---------|----------|----------------------------|
| `GET /api/repos` | — | `[{ id, pulledAt, sizeBytes, **status, chunks, error** }]` | **503 `index-busy`** → "Repos are open in another Commonplace." |
| `POST /api/repos` | `{ repo }` | **202** `{ id, …, status: 'indexing' }` | 400 name, 404 not-found, 409 already, 413 too-big, 502 offline → dialog messages as built |
| `POST …/:owner/:name/refresh` | — | **202** status indexing | 404; **409 `indexing`** → "Still indexing."; 413, 502 as built |
| `DELETE …/:owner/:name` | — | 200 | 404 |
| `POST …/:owner/:name/ask` | `{ question }` ≤ 2,000 chars | 200 `RepoAnswer` | 400 question; 404; 409 busy; **409 `not-ready`** (Ask is disabled then); **422 `no-match`** → "Nothing in this repo matches those words. Try other words."; 502 claude → as built |

Card messages for *failed*: `fts-unavailable` → "Search isn't available: Commonplace couldn't load DuckDB's full-text search. Connect to the internet and press Refresh."; `interrupted` → "Indexing stopped. Press Refresh."; `failed` → "Couldn't index this repo. Press Refresh to try again."

`RepoAnswer` keeps its shape (`src/repos/answer.ts`); a citation's `found` now means "inside a chunk Claude was given" and the UI label for false becomes "(not in the chunks given)".

### Backend

| File | Change |
|------|--------|
| `server/repos/files.ts` (new) | Walk the copy, apply D-12, read each kept file as UTF-8 text. No `require`, `import()` or spawn. |
| `server/repos/chunker.ts` (new) | `web-tree-sitter` with grammars loaded from each package's `.wasm` (`node_modules/tree-sitter-<lang>/`); per-language node types for functions, methods, classes; calls from call nodes; Markdown by heading; others by ~60 lines at blank lines; nodes over 150 lines or 6,000 characters split by lines. |
| `server/repos/indexDb.ts` (new) | Opens `index.duckdb` with `@duckdb/node-api` (pattern: `server/store/database.ts`, one queued connection), schema, `INSTALL`/`LOAD fts`, write a repo's chunks in one transaction, rebuild fts, search, D-13 at open. |
| `server/repos/retrieve.ts` (new) | D-7: top 8 BM25 for the repo, then defining chunks of their `chunk_call` names, within budget. |
| `server/repos/indexer.ts` (new) | One background job per repo; status transitions as in the state diagram; errors logged with `console.error` (name only, M-14). |
| `server/repos/store.ts` | Clone and Refresh as built; list and status from `repo`; Unfollow deletes rows and folder. |
| `server/repos/ask.ts` | Prompt = question + `<UNTRUSTED_REPO>` chunks with `file:start-end`; `--tools ""`; no `--add-dir`; `SESSION_TOOLS = ['StructuredOutput']`. |
| `server/repos/reply.ts` | Citation check against the given chunks (D-11); code from the chunk text, trimmed to the cited lines. |
| `server/repos/routes.ts` | New statuses and errors above. |

### Frontend

| File | Change |
|------|--------|
| `src/repos/api.ts` | `Repo` gains `status`, `chunks`, `error`; messages for `not-ready`, `no-match`, `indexing`, `index-busy`. |
| `src/ui/repos/Repos.tsx` | Card shows "Indexing…", the chunk count when ready, or the failed message; Ask disabled unless ready; the list re-reads every 2 s while any repo is indexing. |
| `src/ui/repos/RepoAnswerView.tsx` | Missing-citation label wording. |
| `src/ui/repos/FollowRepoDialog.tsx` | Busy label "Copying…" (indexing continues on the card). |

## Architecture Changes

`docs/architecture.md`: add module row **repos** (`src/repos/`: repo names, answer shape, calls to `/api/repos`) and **repos server** (`server/repos/`: `/api/repos`, clones under `~/.commonplace/repos`, the chunk index `index.duckdb`, questions through the local `claude` CLI with no tools); add the Repos tab to ui; allowed dependencies: ui → repos; repos → nothing in `src/`; repos server → `src/repos/` and `server/recipes/claude.ts` and `sameOrigin` only (D-17); add `index.duckdb` to Data stores.

| ADR | Decision | From Decision Log | Supersedes |
|-----|----------|-------------------|------------|
| 0013 Followed repos are indexed into their own DuckDB file with full-text search | Storage, chunking by AST with tree-sitter wasm, `fts` download | D-2, D-3, D-4, D-5, D-6, D-12 | — (extends 0008: a second local DuckDB file) |
| 0014 Repo questions are answered from retrieved chunks with no tools | Security stance: Claude gets text, not file access; repo code is never run | D-1, D-7, D-11, D-14 | — (applies 0011's lockdown with no tools) |

## Security, Reliability, Performance (MVP only)

| Area | What the MVP does |
|------|-------------------|
| **Auth & input** | Same-origin on every route; `parseRepoName` before any path or URL; question 1–2,000 chars; body ≤ 16 KB; citations re-checked against given chunks. |
| **Never running repo code (DoD-2)** | Clone with `core.hooksPath=/dev/null`, `core.symlinks=false`, no user git config; no `npm`/build/script in any path; the indexer only `readFile`s; tree-sitter parses text in wasm; Claude gets no tools, so it cannot run anything either. |
| **Failure behaviour** | git fails → follow refused as built. `fts` won't load → repo *failed* `fts-unavailable`. Indexer throws → *failed*. Helper stops mid-index → *failed* `interrupted` at next start. Claude fails or lists another tool → 502. Index file locked → 503. |
| **Limits** | Repo ≤ 200 MB and ~100k files, checked while git runs (D-9); file ≤ 1 MB; chunk ≤ 6,000 chars / 150 lines; prompt ≤ 24 chunks and 60,000 chars; question ≤ 2,000 chars; one question per repo at a time; `claudeCli` 10-minute limit. |
| **Logging** | `console.error` with a static message and the error's name only (M-14). |
| **Performance** | Indexing a 200 MB repo is bounded by the 1 MB file limit and skip list; it runs off the request. Search is one BM25 query plus one join. |

## Testing Approach

| Seam | Type | What it proves |
|------|------|----------------|
| `files.ts` | unit (vitest, temp folders) | D-12 skips; no file outside the copy (symlink files are text after clone) |
| `chunker.ts` | unit, one small fixture per language | AST chunks with names and lines; headings; line fallback; long-node split; calls extracted |
| `indexDb.ts` + `retrieve.ts` | unit with a real temp DuckDB + `fts` | per-repo isolation (GD-009), BM25 order, one-hop budget, D-13 |
| `ask.ts` / `reply.ts` | unit | `--tools ""`, no `--add-dir`; `<UNTRUSTED_REPO>` with tags stripped; citation outside chunks marked |
| DoD-2 | e2e + unit | fake-git repo carrying a `postinstall` and a script that writes a marker if run: after follow, index and ask, no marker exists; `server/repos` spawns only git and claude |
| `/api/repos` flows | Playwright (as built, extended) | follow → indexing → ready; ask disabled until ready; no-match message; failed + Refresh |
| Real runs | manual, in `verify` | ky follow → index → GD-001 and GD-002 answered from chunks |

## Rollout

Ships on PR #38 with the rest of the feature. Before merge: `npm ci` installs `web-tree-sitter` and six grammar packages (TypeScript and TSX share one; pinned exactly; `.npmrc` `ignore-scripts=true` keeps their install scripts from running); the first follow downloads `fts` once. Rollback: revert the PR; `~/.commonplace/repos` can be deleted by hand or with Delete all data.

## Source Control

| Field | Value |
|:------|:------|
| **Feature Branch** | `claude/repo-qa-spike-ade708` |
| **Base Branch** | `main` |
| **Created At (`build` pre-flight)** | 2026-12-05 — existing branch reused (spike branch, PR #38) |

### Repositories Touched

| # | Repository Root | Reason in scope | Pre-Implement Action |
|---|-----------------|-----------------|----------------------|
| 1 | `/Users/dakshinamurthybm/Commonplace` | `server/repos/` indexer and retrieval, `src/repos/` and `src/ui/repos/` states, e2e fixtures, `package.json` dependencies | reused `claude/repo-qa-spike-ade708` (worktree `.claude/worktrees/repo-qa-spike-ade708`) |

### Stacks in Scope

| Stack Name | Role | Language / Framework | Why in scope |
|------------|------|----------------------|--------------|
| `frontend` | app and local helper | typescript / react (Vite plugins under `server/`) | The Repos tab states and `src/repos/api.ts`; `server/repos/` runs inside the Vite server. The config lists only `src/` as source_dirs, so `server/` is covered by this stack by convention, as recipes was. |
