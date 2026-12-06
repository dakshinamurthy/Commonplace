# 0006. Untrusted content is rendered as text under a strict CSP

- Status: accepted (amended 2026-12-05, pdf-ingest D-15)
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

## Amendment (2026-12-05)
A PDF part's tables arrive from Docling as Markdown pipe tables. `src/pdf/partBlocks.ts` reads only that table structure (header row, divider, rows) and the app builds a `<table>` whose every cell is plain text; nothing else in a part is parsed, and no HTML from the content is ever rendered. This adds structure without rendering untrusted markup, so it amends rather than supersedes this ADR (pdf-ingest technical-design.md D-15).
