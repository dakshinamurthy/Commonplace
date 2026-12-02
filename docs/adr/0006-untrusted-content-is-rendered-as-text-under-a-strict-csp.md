# 0006. Untrusted content is rendered as text under a strict CSP

- Status: accepted
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-14)

## Context
OCR text, notes and rules files are untrusted and could carry HTML or `javascript:` links.

## Decision
Render all such content as text; link only `http(s)` URLs with `noopener noreferrer`; CSP blocks inline scripts and outside connections.

## Rejected
Rendering Markdown to HTML.

## Consequences
No rich formatting in notes for now; adding it needs a sanitiser and a new ADR. Code: `src/ui/`, `index.html`.
