# Conversation: plan (image-sorting, #31)

## subagent_summary (2026-12-05, plan Steps 1-3, sandbox)
Inputs checked against `progress.yaml` → `phases.security.artifact_versions`: feature-spec, prompt, technical-design, security-review and golden-data (md and json) hashes all match. Wrote three files; ran no git.

- `user-flows.md` (495 lines): 16 flows (5 primary, 1 alternative, 3 error, 3 edge, 4 abuse), each with steps, a Mermaid diagram and exits. Security hand-off flows 1–5 map to UF-008, UF-012, UF-013, UF-010/011, UF-015. Every P0 and P1 requirement has a flow (R-011 is the eval gate). The UX check against prototype v1 found 5 gaps, none blocking.
- `test-plan.md` (457 lines): 71 cases. 13 E2E, 35 TC (22 unit, 11 integration, 1 eval, 1 manual), TC-SEC-04..14 adopted as given, and 12 TC-SEC-AI (01..04 adopted). 49 P0, 20 P1 and 2 P2. All 29 GD cases are cited. The stand-in `claude` picks its answer from trigger words in the OCR text, because the store's env is fixed per Playwright run.
- `tasks.md` (402 lines): 17 tasks (S: 8, M: 9). The starting frontier is T-001 (the tracer: content classified end to end) and T-010 (the tool-less `prompt` pipe). Critical path: T-001 → T-005 → T-008 → T-009 → T-017. T-016 (the R-011 gate) is blocked by the user's labels on GD-017..029 and by `eval-plan`. A script confirmed that every case and GD belongs to exactly one task.
- DoD-1..3: each is proved by named E2E cases and built by named tasks (see the tasks.md table).
- Back-propagation proposed, not applied: FAKE_CLASSIFY → trigger words (design); stale label notes (spec, design); the poll route name (security review); one Not classified sentence.
- Open for the user: the Step 1–3 check-ins and the breakdown approval, labels GD-017..029, the real-run spend (OI-3), and the Not classified wording.
