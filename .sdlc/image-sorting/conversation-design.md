# Conversation: design (image-sorting, #31)

## grill round 1 (2026-12-05)
Q1 one combined Claude run (type, prompts, title, tags) replacing suggest.ts's run · Q2 queue in the store server, one at a time, 30 s per-call timeout · Q3 `classification` + `prompts` columns on draft and note, copied by Keep · Q4 Upload dialog stays open through OCR and classification, Cancel discards · Q5 Folder watch summary updates per file with an Ignored list; ignored file's folder_file row kept with note_id NULL · Q6 `prompt` pipe kind, exempt from the keyword raise, no --chrome, --tools '', ADR 0011 amendment, one pipe per prompt built on the server · Q7 tooling/evalClassify sharing run/report with evalRecipes · Q8 no feature flag.
The user: "Yes to all" → D-1..D-8 as recommended.

## grill round 2 (2026-12-05)
Q9 (corrects Q2) POST /classify queues and returns 202; client re-reads drafts every 2 s only while a draft is waiting or classifying · Q10 spec change to R-008: server restart → Not classified; a page reload doesn't interrupt (diff shown) · Q11 prompts not found in the text are dropped; none left → Not classified · Q12 Keep while waiting cancels the job; the note has no classification.
The user: "Yes. Agree to all" → D-9..D-12; R-008 diff applied to feature-spec.md.

## grill round 3 (2026-12-05)
Q13 `prompt` pipes run without Allow once, show their own answer, pass nothing on ("nothing passed on" joint) · Q14 Make a recipe 422/failure leaves the draft with an alert; note and recipe are made only when the pipeline returns · Q15 shared understanding confirmed; frontier empty.
The user: "Yes to all" → D-13, D-14; grill done.

## subagent_summary (2026-12-05, design Steps 5–8)
Wrote technical-design.md (about 3,300 prose words): D-1..D-14 from the grill, plus D-15..D-28, which are design defaults for the user's approval. The defaults cover `/classify` rules, the in-memory Ignored list, discard nulling folder_file, the PATCH allow-list, one Not-classified message, title and tags from the combined run, the prompt-pipe shape (first 12 prompts, `does` ≤ 2000), Make a recipe through the Review step, `asPrompts` on Keep, the default model with a 4000 cap, Sec-Fetch-Site on `/classify`, no kill on cancel, a Prompt chip, and three classify modules. Architecture diff and ADR plan: amend 0011 for the `prompt` pipe and add new ADR 0014 for the store-server classification queue. Proposed spec and prompt edits (R-003, R-005, R-010/§7c, prompt.md) are listed in the design and not applied. Golden set refined to schema 3: the contract is locked to technical-design.md#classify-answer-contract with four fields. GD-017..GD-022 were added and await the user's labels (Q-1). No existing label changed. Source Control: feature/image-classification from main, Commonplace. Stack in scope: frontend (changes also in server/ and tooling/).

## design approval (2026-12-05)
Presented: D-15..D-28 defaults, ADR plan (0011 amend, 0014 new), proposed spec and prompt edits, labels for GD-017..022.
The user: "Approve design". Labels for GD-017..022 not given yet (they block eval-plan, not build).
