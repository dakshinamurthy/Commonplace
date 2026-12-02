# 0004. Local OCR with bundled language data

- Status: accepted
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-4)

## Context
Screenshots may contain personal data and must stay local.

## Decision
`tesseract.js` (English) in a Web Worker, loading language data from `public/ocr/`.

## Rejected
Cloud OCR; loading data from a CDN.

## Consequences
Larger bundle; no network needed. More languages need a new ADR. Code: `src/ocr/`.
