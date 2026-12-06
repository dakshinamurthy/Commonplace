# 0013. Followed repos are indexed into their own DuckDB file with full-text search

- Status: accepted
- Date: 2026-12-05
- Feature: repo-qa (technical-design.md, Decision Log D-2, D-3, D-4, D-5, D-6, D-12, D-13, D-16)

## Context
Repo questions must be answered from the repo's code and docs, which Commonplace reads, chunks and stores itself (the user's design definition of done), and no code from a followed repo may ever run. Notes already live in a local DuckDB file behind `server/store/` (ADR 0008).

## Decision
- Chunks live in a separate file, `~/.commonplace/repos/index.duckdb`, opened only by the repos helper; the notes store is untouched. Tables: `repo` (status indexing / ready / failed), `chunk`, `chunk_call`.
- Code in JavaScript, TypeScript, TSX, Python, Go, Rust and Java is chunked by AST (functions, methods, classes) with `web-tree-sitter` and the official grammar `.wasm` files; Markdown by headings; other text by about 60 lines. Only text files ≤ 1 MB outside generated and vendored folders are read.
- Chunks are found with DuckDB's `fts` extension (BM25). It is installed once from extensions.duckdb.org (signed); if it can't load, indexing fails with a clear message, never a silent fallback.
- Indexing runs in the background after a clone or Refresh. A repo left indexing when the helper stops is marked failed at next start; nothing resumes on its own.
- Indexing only reads file bytes and parses them in wasm: no install, build, script, hook or import of the repo.

## Rejected
Tables in the notes store (mixes notes with disposable data). Line-only chunking (splits functions). The TypeScript compiler API (JS/TS only). Embeddings (no embedding model in the app). Plain SQL word matching as a fallback (silently worse answers).

## Consequences
- A second local DuckDB file; Delete all data removes it with the rest of `~/.commonplace`.
- New dependencies: `web-tree-sitter` and six grammar packages (TypeScript and TSX share one). Each ships its `.wasm` and prebuilt binaries; the native `tree-sitter` peer is optional and not installed, and `.npmrc` `ignore-scripts=true` stops install scripts (security review F-6).
- The first follow needs the network to download `fts`; CI does too.
- Only one Commonplace process can hold the index; a second gets "Repos are open in another Commonplace".
