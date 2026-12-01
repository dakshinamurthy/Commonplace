# Conversation — security

## subagent_summary (BoB security, 2026-12-01)

Wrote `security-review.md` (independent design-level review, sandbox, user not reachable). Verdict: Approve. 17 findings: 0 Critical, 0 High, 5 Medium, 9 Low, 3 Info. SC-001..SC-004 all Resolved (none waived or carried forward). Not AI-driven: AI steps (5, 6b) recorded as no AI surface / not applicable.

Medium findings: demo build cannot meet the stated CSP (F-1); Markdown export can carry Obsidian-executable content and front-matter injection (F-3); image dimension and OCR time unbounded (F-5); rules parser key/placeholder handling and unmarked custom rules (F-6); URL validation covers only OCR links, not findings or reason placeholders (F-7).

Proposed design edits for the user: E-1 demo gets a hash-based CSP and no OCR (recommended answer: yes, acceptable, since R-016 needs only classification); E-2 add image/OCR/text limits; E-3 define export escaping and filename rules. Info: `models.review` is unset in config. No code, spec, design, ADR or progress.yaml was edited.
