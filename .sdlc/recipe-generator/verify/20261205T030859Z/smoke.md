# Smoke walk: recipe-generator, real Claude Code and Chrome

The app was run with `npm run dev`. Recipes, runs and LaunchAgent files went to scratch folders (`COMMONPLACE_HOME`, `COMMONPLACE_LAUNCH_AGENTS`), and notes went to a scratch DuckDB (`COMMONPLACE_DB`, `npm run store`). The real `launchctl` loaded the job. I drove the walk in the app's browser pane through its own UI.

| # | User action | Visible check | Result |
|---|-------------|---------------|--------|
| 1 | New › Recipe, type "Every Wednesday, open https://example.com and read the page title. Then email the title to me.", Make pipeline | The real Claude Code returns "Weekly Page Title Email" with two pipes: Open (automatic) and Email ("Asks you first") | Pass |
| 2 | Save as widget, Run | "What "Open" found" says the title is Example Domain; the run waits at "Next: Email. Emails the page title to you." with "Allow once: Email" and Stop; the tab reads "Recipes · 1 waiting" | Pass |
| 3 | Stop | The result shows "Stopped" and "Stopped at your no"; the tab is back to "Recipes" | Pass |
| 4 | Edit pipe 1's name to "read title", Done | The card shows "Step 1 of 2: read title"; the saved file holds it | Pass |
| 5 | Insert a pipe after Email: "submit the form", set to Automatic, Done | It is saved as "Asks you first": the classifier raised it | Pass |
| 6 | ← Earlier on it; Remove; Undo | It moves to step 2, is removed, and comes back at step 2; on disk: read title:automatic, submit the form:asks, Email:asks | Pass |
| 7 | Schedule Turn on; Turn off | On: the plist is written and launchd loads it (Weekday 3, 09:00). Off: the file is removed and the job unloaded | Pass |
| 8 | Turn on again, Delete › Yes, delete | "No recipes yet"; the recipe, its runs and its plist are gone; the job is unloaded | Pass |

Console: the only errors were a 502 and an ImportFailedError, both before the store was started. There were none during the walk.
Seen, not a defect: Claude Code marked both pipes "Repeats" in a weekly recipe; whether every pipe of a scheduled recipe should repeat is a golden-set question (FL-3). (An earlier note here said the day chips weren't prefilled; that wasn't checked in the walk and the code prefills them from the schedule text, `ScheduleRow.tsx:10`, so it was removed.)
