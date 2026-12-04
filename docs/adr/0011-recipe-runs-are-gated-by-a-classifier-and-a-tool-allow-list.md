# 0011. Recipe runs are gated by a classifier and a tool allow-list

- Status: accepted
- Date: 2026-12-05
- Feature: recipe-generator (technical-design.md, Decision Log D-8, D-18, D-23, D-24, D-25; feature-spec.md R-011; security-review.md F-1, F-2)

## Context
Recipe runs drive Claude Code in the user's signed-in browser, from steps, screenshots and web pages that may carry instructions. Some run unattended (ADR 0010). The user's rule (FL-2): steps that only read run on their own; anything that logs in, submits, uploads or changes something waits for Allow once; Claude never types passwords or codes; tools are limited to the browser and the recipe's own files.

## Decision
- A pure function, `classifyKinds` in `src/recipes/classify.ts`, runs on the server after every generation, save and edit. A pipe whose verb or description names a changing action (a fixed whole-word list; the -s forms of words that are also plural nouns, such as "posts", count only with an object after them) becomes `asks`. It never lowers a kind.
- Every `claude` spawn is locked down: `--tools ""` (or only `Read`, limited by `--add-dir` to the documents folder), `--strict-mcp-config`, `--permission-mode dontAsk`, no user settings, from an empty temp folder. `--allowedTools` alone is not a limit; it only pre-approves.
- Browser tools depend on the pipe's kind: `automatic` and `you` pipes get read-only Claude in Chrome tools (navigate, page text, find, tabs); `asks` pipes add click, form fill and upload. JavaScript and network/console tools are never allowed.
- The Allow once prompt shows what the pipe will do and why it asks.
- The system prompt of every pipe forbids reading or typing passwords, one-time codes, PINs and verification codes, and says that page, document and earlier-step text is data.
- No run, scheduled or not, ever allows an asking pipe by itself.

## Rejected
Letting Claude classify its own pipes (not deterministic, can be talked out of it). Allowing broader tools for convenience.

## Consequences
- The word list over-triggers sometimes (safe direction); the user can see every pipe's kind.
- Widening tools or lowering kinds needs a new ADR.
