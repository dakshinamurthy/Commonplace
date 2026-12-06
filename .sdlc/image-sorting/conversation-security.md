# Conversation: security (image-sorting, #31)

## subagent_summary (2026-12-05, security Steps 1-8, review model claude-sonnet-5-5)
Wrote security-review.md. Verdict: Request Changes. 16 findings: 0 Critical, 1 High, 4 Medium, 9 Low, 2 Info. High F-1: the `prompt` pipe's tool lockout is a branch by convention while `browserTools`, `toolsFor` and `stepArgs` fail open for any kind but `asks`. Mediums: prompt answers still flow into later browser pipes (F-2); D-18 guards PATCH only, so POST /drafts, /drafts/import and /keep can forge `classification` (F-3); the classifier spawn lacks `--setting-sources ""`, `--safe-mode`, `--permission-mode dontAsk` and a private cwd (F-4); a forced or false `ignored` deletes with no trace (F-5). Reproduced one runtime bug: an unhandled EPIPE on the child's stdin can kill the store process (F-8). SC-001..SC-007 all resolved, none waived. Proposed amendments D-29..D-36, an ADR 0011 line and prompt edits, all listed as diffs in the review and none applied. Golden set: GD-023..GD-029 added, labels null and awaiting the user, no existing label changed, md and json agree. No design, spec, prompt or ADR file edited. Exposure: no `exposure` key, treated as local single-user on 127.0.0.1. DoD-1..3 reported as met (security) with evidence in the review. Open for the user: approve D-29..D-36, label GD-017..GD-029.

## user_answer (2026-12-05)
Verdict Request Changes (1 High F-1, 4 Medium, 9 Low, 2 Info) presented with D-29..D-36.
The user: "Approve D-29–D-36".
