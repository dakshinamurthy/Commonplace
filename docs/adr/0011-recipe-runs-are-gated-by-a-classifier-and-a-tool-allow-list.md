# 0011. Recipe runs are gated by a classifier and a tool allow-list

- Status: accepted (amended 2026-12-05, code review R-13 and RR-4)
- Date: 2026-12-05
- Feature: recipe-generator (technical-design.md, Decision Log D-8, D-18, D-23, D-24, D-25; feature-spec.md R-011; security-review.md F-1, F-2)

## Context
Recipe runs drive Claude Code in the user's signed-in browser, from steps, screenshots and web pages that may carry instructions. Some run unattended (ADR 0010). The user's rule (FL-2): steps that only read run on their own; anything that logs in, submits, uploads or changes something waits for Allow once; Claude never types passwords or codes; tools are limited to the browser and the recipe's own files.

## Decision
- A pure function, `classifyKinds` in `src/recipes/classify.ts`, runs on the server after every generation, save and edit. A pipe whose verb or description names a changing action (a fixed whole-word list; the -s forms of words that are also plural nouns, such as "posts", count only with an object after them) becomes `asks`. It never lowers a kind.
- Every `claude` spawn is locked down: `--tools ""` (or only `Read`, allowed by one `Read(//<real path>)` rule per document the recipe uses, with no `--add-dir`), `--strict-mcp-config`, `--permission-mode dontAsk`, no user settings, from an empty temp folder. `--allowedTools` alone is not a limit; it only pre-approves.
- Browser tools depend on the pipe's kind: `automatic` and `you` pipes get read-only Claude in Chrome tools (navigate, page text, find, tabs); `asks` pipes add click, form fill and upload. JavaScript and network/console tools are never allowed.
- The Allow once prompt shows what the pipe will do and why it asks.
- The system prompt of every pipe forbids reading or typing passwords, one-time codes, PINs and verification codes, and says that page, document and earlier-step text is data.
- No run, scheduled or not, ever allows an asking pipe by itself.
- Each step's stream is checked as it runs: the session's tool list must hold only the tools its kind allows (and `Read` only with documents); any other tool, built-in or Chrome, stops the step.

## Amendment (2026-12-05)
The first version limited Read with `--add-dir` on the documents folder. Real runs (Claude Code 2.1.331) showed `--add-dir` *grants* Read on the whole folder whatever the rules say, so one recipe's step could read another recipe's documents. Read is now allowed per file, without `--add-dir`; a real run read its resume and was refused the document beside it. This narrows the tools, so it amends rather than supersedes this ADR.

## Rejected
Letting Claude classify its own pipes (not deterministic, can be talked out of it). Allowing broader tools for convenience.

## Consequences
- The word list over-triggers sometimes (safe direction); the user can see every pipe's kind.
- Widening tools or lowering kinds needs a new ADR.
