# 0001. Browser-only app with no backend

- Status: accepted, amended by 0007 (2026-12-03): one optional same-origin endpoint, `/api/page-meta`, reads public pages for link titles; there is still no server for data. Amended by 0008 (2026-12-03): data may live in a local server.
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-1)

## Context
The spec requires that no data leaves the browser, and the prototype is used by one person.

## Decision
Build a static single-page app; every feature runs in the tab.

## Rejected
Node/Express backend: hosting, auth and a network surface with no MVP need.

## Consequences
No server to run or secure. Sync, accounts and sharing need a new ADR. Code: all of `src/`.
