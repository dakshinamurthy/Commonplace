# 0008. Data lives in IndexedDB or a local server

- Status: accepted
- Date: 2026-12-03
- Feature: duckdb-store (spike; `.sdlc/duckdb-store/progress.yaml`)
- Supersedes: 0003. Amends: 0001.

## Context
Notes, links and URLs need a store that can grow into a graph and take data from outside the browser (folder watch, feeds). The user decided: "Data can live either in indexdb or in a server."

## Decision
A note store may be the browser's IndexedDB or a server. This version uses a local server: a DuckDB file (`data/commonplace.duckdb`) behind `server/store/` on 127.0.0.1, which the app reaches at the same-origin `/api/store`. IndexedDB is read once, to import notes kept before the change.

## Rejected
Keeping IndexedDB as the only store: it can't be reached by a folder watcher or a feed, and it is a poor fit for graph queries.

## Consequences
The app needs the store server running (`npm run store`). Data stays on the user's computer in one file; backing it up means copying that file. Only `server/store/` writes it; in the browser, only `notes/` and `capture/` call it.
