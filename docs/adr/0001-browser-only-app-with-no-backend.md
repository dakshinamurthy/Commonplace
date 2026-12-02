# 0001. Browser-only app with no backend

- Status: accepted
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
