## grill — round 1 (runs, schedules, safety, API)

Questions and recommended answers as presented on 2026-12-04; user answer (verbatim): "yes to all"

- D-1 (Q1) Scheduled entry: launchd runs `node server/recipes/scheduled.ts <recipeId>`, standalone, reusing Runs, RecipeStore and stepArgs.
- D-2 (Q2) Pause: a run at an `asks` pipe saves step, found, its own pipeline and inputs, and `waitingSince`, then the process exits; Allow once resumes it in the app's helper. App-started runs work the same way.
- D-3 (Q3) 24 h stop: lazy; any waiting run older than 24 h becomes `stopped` when runs are read.
- D-4 (Q4) Chrome closed or `claude` missing at schedule time: fail fast, "Scheduled run didn't start: <reason>"; never open Chrome.
- D-5 (Q5) Plist `~/Library/LaunchAgents/com.commonplace.recipe.<uuid>.plist`, absolute node and claude paths, StartCalendarInterval per weekday, logs in `~/.commonplace/logs/`, `launchctl bootstrap/bootout gui/<uid>`; tests override `COMMONPLACE_LAUNCH_AGENTS`, `COMMONPLACE_LAUNCHCTL`.
- D-6 (Q6) `recipe.schedule?: { days: number[], time: "HH:MM" }`, apart from Claude's text; on only when the user picks.
- D-7 (Q7) Overlap: skip a firing while a run of that recipe is running or waiting; log line only.
- D-8 (Q8) Classifier: pure function in `src/recipes/pipeline.ts`, run after generate, on save and on edit; whole-word list; only raises `automatic` to `asks`; leaves `you`.
- D-9 (Q9) Edit API: one `PUT /api/recipes/saved/:id { pipeline }`; insert/remove/reorder/Undo in the browser; spec §7e updated.
- D-10 (Q10) A waiting run keeps its own pipeline copy.
- D-11 (Q11) Zero pipes → `422 { error: "not-a-recipe" }`, UI "Couldn't make a recipe from this. Write the steps you want done."; other bad shapes stay 502.
- D-12 (Q12) No pinned model.
- D-13 (Q13) "Recipes · N waiting" from `GET /api/recipes/runs?status=waiting` on load and window focus; waiting cards show Allow once / Stop.
- D-14 (Q14) No flag; Delete all unloads and removes jobs before deleting files.

## grill — round 2 (editor, schedule UI, limits)

User answer (verbatim): "Yes" (also confirms shared understanding; frontier empty)

- D-15 (Q15) Drag and drop deferred; Alt+↑/↓, ← Earlier / Later →, Remove + Undo, + on a joint.
- D-16 (Q16) Schedule row: weekday chips and a time field, prefilled from Claude's text, off until Turn on; Turn off removes the job.
- D-17 (Q17) A scheduled run with a missing input or document fails at start with "Needs <name>".
- D-18 (Q18) 10-minute timeout per pipe; no whole-run cap.
