# 0005. Viewing rules are a runtime Markdown decision table

- Status: accepted
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-11, D-12, D-22)

## Context
Reviewers must change classification rules without a rebuild, and read them easily.

## Decision
A Markdown table (Verdict, When, Reason) with AND-only conditions over declared signals, first match wins, re-read on every classification; invalid rules give a row-numbered error and no verdict.

## Rejected
A full expression language; parsing once at build; falling back to the last valid rules.

## Consequences
OR is expressed as extra rows. Automated findings (next release) must feed the same rules. Code: `src/rules/`, `public/rules/viewing-rules.md`.
