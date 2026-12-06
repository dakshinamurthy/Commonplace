# 0011. Recipe runs are gated by a classifier and a tool allow-list

- Status: accepted (amended 2026-12-05, code review R-13 and RR-4; amended 2026-12-05, image-sorting D-6, D-13, D-21, D-27, D-29, D-30)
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

## Amendment (2026-12-05, image-sorting)
Screenshot prompt sets become recipes whose pipes each send one of the user's prompts to Claude ([image-sorting technical-design.md](../../.sdlc/image-sorting/technical-design.md), Decision Log D-6, D-13, D-21, D-27, D-29, D-30). A fourth pipe kind, `prompt`, carries them:
- A `prompt` pipe gets no tools: `--tools ""`, `--no-chrome`, no `--allowedTools`, no `Read`, and its stream is checked with `watchStepTools([])`, so any tool stops it.
- Dispatch is fail-closed (D-29): one function chooses a pipe's args and allowed tools together; for `prompt` it gives `allowed = []`, and the helpers that add Chrome tools, `Read` or `--chrome` throw on `prompt`.
- The keyword classifier never raises a `prompt` pipe to `asks`, as it leaves `you` alone. With no tools there is nothing to gate, so a `prompt` pipe never asks for Allow once.
- A `prompt` pipe shows its own answer and passes nothing on to the next pipe (D-30): later pipes' earlier-step text skips `prompt` answers, in recipes that mix kinds too.
- The generator's schema leaves `prompt` out, so Claude can't generate one. The server builds `prompt` pipes from a prompt set, one per prompt, with no Claude call; the user may also pick the kind in the editor. Toward `prompt` this removes tools. Away from `prompt` the pipe is saved like any other: `does` ≤ 300 and the keyword classifier apply. Dispatch is fail-closed: no code path gives a `prompt` pipe `--chrome` or any tool.

This narrows the tools a pipe can get, so it amends rather than supersedes this ADR.

## Rejected
Letting Claude classify its own pipes (not deterministic, can be talked out of it). Allowing broader tools for convenience.

## Consequences
- The word list over-triggers sometimes (safe direction); the user can see every pipe's kind.
- Widening tools or lowering kinds needs a new ADR.
