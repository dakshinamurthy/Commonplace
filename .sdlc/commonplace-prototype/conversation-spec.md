# Conversation — spec

## subagent_summary (BoB spec, 2026-12-01)

Wrote `feature-spec.md` for the prototype slice: 16 P0 requirements (capture→OCR→review→notes→search/related/links/graph→Markdown export; Worth watching? panel with runtime Markdown rules, separate watch value and claim support, readable rule errors), 2 P1, 1 P2. Work type New Feature (greenfield, assumed). Justification Adequate 16/25. Not AI-driven (rule-based classifier on entered findings; OCR local and user-reviewed), so no prompt.md or golden data. 4 traditional security callouts. Scorecard 94/110. User was not reachable; checkpoints were not approved.

Open questions (recommended answers used as assumptions): Q-1 rules format (Verdict | When | Reason table, AND conditions); Q-2 folder watch P1; Q-3 OCR not AI; Q-4 claim support reviewer-entered; Q-5 pilot targets 80%/70%/30s; Q-6 greenfield; Q-7 overlap threshold in design; Q-8 export as zip.
