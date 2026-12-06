# 0014. Repo questions are answered from retrieved chunks with no tools

- Status: accepted
- Date: 2026-12-05
- Feature: repo-qa (technical-design.md, Decision Log D-1, D-7, D-10, D-11, D-14, D-17; feature-spec.md R-007, R-008, R-011)

## Context
The spike let Claude Code read a followed repo with Read, Grep and Glob, limited by `--add-dir` and dontAsk. That limit depended on CLI behaviour (ADR 0011's amendment found `--add-dir` grants its whole folder). Repo text is untrusted and may carry instructions.

## Decision
- Commonplace picks the chunks for a question (ADR 0013): the top 8 by BM25 for that repo, then chunks defining names those call, at most 24 chunks or 60,000 characters. If nothing matches, the user is told so and Claude is not run.
- `claude -p` gets the question and the chunks in the prompt, inside one `<UNTRUSTED_REPO>` block with the tag stripped from repo text, and runs with ADR 0011's lockdown and `--tools ""`: no file, shell or web tool, and no `--add-dir`.
- The streamed tool-list check allows only `StructuredOutput` (added by `--json-schema`); any other tool stops the session.
- A citation counts only when its file and lines overlap a chunk given for that question; code shown comes from that chunk.
- The repos server may use `server/recipes/claude.ts` and `sameOrigin` rather than copying them.

## Rejected
Chunks plus file tools (keeps the CLI-dependent limit). Letting Claude ask for more chunks mid-answer (needs a tool).

## Consequences
- What Claude can see is fixed by Commonplace, not by CLI flags; this applies ADR 0011 with no tools at all.
- Answers are limited to what retrieval finds; a question whose answer lies in unretrieved code gets a weaker answer, measured by the golden dataset.
- The 60,000-character budget caps tokens per question.
