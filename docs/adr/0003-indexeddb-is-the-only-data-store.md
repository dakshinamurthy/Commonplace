# 0003. IndexedDB is the only data store

- Status: superseded by 0008 (2026-12-03)
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-3, D-10)

## Context
Notes and original images must persist across reloads without leaving the browser.

## Decision
IndexedDB via `idb` with stores drafts, notes, links, attachments; backlinks derived from links.

## Rejected
localStorage: about 5 MB and strings only.

## Consequences
Data is per browser and can be cleared by the user or browser; export is the backup. Only `notes/` and `capture/` write it.
