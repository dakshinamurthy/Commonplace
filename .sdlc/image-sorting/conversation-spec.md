# Conversation: spec (image-sorting, #31)

> Transcript of the spec phase. Interview answers are recorded verbatim in `progress.yaml` → `phases.spec.interview`.

---

## 2026-12-05T15:48:32Z · Subagent (spec) · subagent_summary

Wrote `feature-spec.md` (Enhancement, AI-driven: classification; R-001..R-011 P0, R-100..R-101 P1; Adequate 17/25; completeness 96/110), `prompt.md` (prompt 1: classify OCR text, `CLASSIFY_SCHEMA`; prompt 2: tool-less `prompt` pipe) and `golden-data.{md,json}` (13 cases: happy 4, edge 4, negative 2, adversarial 2, regression 1; every label awaits the user). Six security callouts SC-001..SC-006 (one High: SC-002). No blocking open question for design; OQ-1..OQ-8 carry recommended answers. DoD-1..3 are P0 requirements R-001, R-003..R-005, R-006 with Given/When/Then.

---

## 2026-12-05T16:04:33Z · Subagent (spec) · subagent_summary

Revised for the user's Ignored outcome (2026-12-05: "No draft, listed as ignored"; "That, plus harmful steps"; "Never miss one"). `feature-spec.md`: new P0 R-012 (Ignored: looks unsafe), R-011 now requires 0 ignored misses, ≥ 90% of the rest and 0 wrong types (a false Ignored counts as wrong); impact rows 9–10; SC-001 and SC-006 revised, SC-007 (false Ignored) added; OQ-9 (recovery) and OQ-10 (GD-008 vs GD-013). `prompt.md`: `ignored` added to the enum with both kinds. Golden set: user labels GD-001..GD-013 kept as set; GD-014..GD-016 added awaiting the user's label.
