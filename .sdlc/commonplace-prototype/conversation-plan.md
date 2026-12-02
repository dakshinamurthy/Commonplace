# Conversation Log — Plan (`plan`)

> Feature: commonplace-prototype
> Phase: plan
> Skill: bob-plan
> Artefact: user-flows.md, test-plan.md, tasks.md
> Started: 2026-12-01
>
> Append-only chronological transcript of the conversation between the user, the orchestrator, and the phase subagent for this phase. See `templates/conversation-protocol.md` in BoB for the entry format.

---

## 2026-12-01T00:00:00Z · Subagent (plan) · subagent_summary

Wrote three artefacts (sandbox; user not reachable, so the per-stage check-ins and the Step 7 task approval are marked "user to check"):

- `user-flows.md` (~3,900 words): 20 flows (5 primary, 6 alternative incl. 1 P1, 4 error, 2 edge, 3 abuse), each with a Mermaid diagram and exits; UF-SEC-1..6 all mapped; no designs exist, screens needing UX listed.
- `test-plan.md` (~6,100 words, of which Appendix A holds the E2E cases): 57 cases (42 TC-, 15 TC-SEC- adopted as given): 32 P0, 18 P1, 7 P2; 21 Playwright E2E with registry, 26 unit, 6 integration, 4 manual. E2E runs against `vite preview` of the production build (F-16). No AI/golden cases.
- `tasks.md` (~3,700 words): 17 vertical-slice tasks (15 P0, 2 optional P1 last; S: 8, M: 9); T-001 scaffold + CI + ESLint readable-code limits; T-002 tracer bullet; critical path T-001→T-002→T-004→T-011→T-012→T-013. Every test case in exactly one task; each task names its architecture modules.

Key decisions: export uses standard relative links only (R-010, D-8, D-17); demo has no OCR, upload shows "Upload needs the served app" (D-13); 25 MP rejection text and an accessible graph node list are plan-level choices. Open: Q-P1..Q-P4 in tasks.md (spec TL;DR still mentions wiki links). No spec, design, security review, ADR, architecture map, progress.yaml or code edited.

---
