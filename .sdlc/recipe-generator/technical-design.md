# Recipe generator — Technical Design

> Written for the engineer who will build it, readable in 15–20 minutes. Spec: [`feature-spec.md`](./feature-spec.md). Grill log: [`conversation-design.md`](./conversation-design.md).

| Field | Value |
|:------|:------|
| **Author / Reviewers** | Claude / the user |
| **Issue** | N/A (PR #30) |
| **Status** | Approved (2026-12-05) |
| **Feature flag** | None (D-14) |

## TL;DR

- **Building**: the full-lane recipe generator on the kept thin build (`bc358b4`). It adds editing pipes in place, insert/remove/reorder, launchd schedules, scheduled runs while Commonplace is closed, paused runs that survive restarts, and a run-safety classifier.
- **MVP flow**: the Naukri recipe is scheduled for Monday 09:00. launchd starts `node server/recipes/scheduled.ts <id>`, the run reads pages until the first asking pipe, saves itself as `waiting` and exits. The user opens Commonplace, sees "Recipes · 1 waiting", presses Allow once, and the app's helper finishes the run.
- **Shaping decisions**: a standalone scheduled entry (D-1). A run pauses by saving and exiting, not by staying alive (D-2). All edits are one whole-pipeline `PUT` checked like Claude's output (D-9). The classifier only ever raises a pipe to `asks` (D-8).
- **Deferred**: drag and drop (D-15), macOS notifications, script or skill output, other tools, a pinned model.
- **Blocking open questions**: none.

## MVP Scope

| In the MVP | Deferred (not in MVP) |
|------------|-----------------------|
| Edit a pipe in place: verb, does, kind, repeats, passes (R-006) | Drag and drop of pipes (prototype F27): the keyboard covers R-007 |
| Insert (+ on a joint), Remove with Undo, Alt+↑/↓ and ← Earlier / Later → (R-007) | Horizontal/vertical pipe layout switch (F28): the current list stays |
| Delete a recipe (R-008) | macOS notifications for waiting runs |
| Schedule row: weekday chips + time, Turn on/off, one launchd job (R-008) | Opening Chrome for a scheduled run (D-4) |
| `scheduled.ts` headless entry (R-009) | Pinning a model (D-12) |
| Disk-backed runs; waiting count; 24 h stop (R-010) | Script / skill-tool output (D3 of the thin build) |
| Classifier, tool allow-list, untrusted wrapping (R-011) | |
| "Scheduled run didn't start" on the card (R-100) | |
| 422 not-a-recipe refusal (R-002, GD-006) | |

No new dependencies. launchd and `pgrep` are part of macOS.

## Decision Log

D-1 to D-18 were settled with the user in the grill (2026-12-04, "yes to all" / "Yes"). D-19 to D-22 are defaults this design added (approved 2026-12-05). D-23 to D-25 come from the security review (approved 2026-12-05, "Approve the fixes").

| # | Decision | Chosen | Rejected alternative | Why |
|---|----------|--------|----------------------|-----|
| D-1 | How launchd starts a run | `node --no-warnings server/recipes/scheduled.ts <recipeId>`, reusing `Runs`, `RecipeStore`, `stepArgs` | launchd calls the Vite helper over HTTP | The helper exists only while `vite` runs (`recipesPlugin.ts`); Node 23 runs `.ts` as `npm run store` does |
| D-2 | Pause at an `asks` pipe | Save the run (`waiting`, `waitingSince`, own pipeline and inputs) and end its loop; Allow once resumes it in whichever process answers | Keep the process alive up to 24 h | Survives sleep and restarts; one code path for app and schedule (R-010) |
| D-3 | 24 h stop | Lazy: reading runs turns any `waiting` run with `waitingSince` > 24 h ago into `stopped`, reason "No answer in 24 hours" | A timer | Nothing needs to be running; testable with an injected clock |
| D-4 | Chrome closed or `claude` missing at schedule time | Fail fast: run saved `failed`, reason "Scheduled run didn't start: Chrome isn't open" / "…: Claude Code not found" | Open Chrome | No unattended agency (SC-004) |
| D-5 | launchd job | `~/Library/LaunchAgents/com.commonplace.recipe.<uuid>.plist`; absolute `node` (`process.execPath`) and `claude` paths captured when scheduling; one `StartCalendarInterval` per weekday; stdout/stderr to `~/.commonplace/logs/<uuid>.log`; `launchctl bootstrap|bootout gui/<uid>` | cron | launchd catches up after sleep; minimal PATH needs absolute paths |
| D-6 | Schedule data | `recipe.schedule?: { days: number[] /*0=Sun..6=Sat, 1–7 unique*/, time: "HH:MM" /*24 h*/ }`, kept apart from `pipeline.schedule` text | Parse Claude's text into the job | Only the user's choice makes a job |
| D-7 | Overlap | A firing is skipped (log line only) while a run of that recipe is `running` or `waiting` | Queue it | SC-007 |
| D-8 | Classifier | `classifyKinds(pipeline)` in `src/recipes/pipeline.ts`; whole-word, case-insensitive match on `verb` + `does` against the list below; `automatic` → `asks`; `you` and `asks` untouched | Ask Claude to classify | Deterministic, testable, never weaker (R-011) |
| D-9 | Edit API | One `PUT /api/recipes/saved/:id { pipeline }`; insert/remove/reorder/Undo happen in the browser | Per-step routes | One check path (R-006); spec §7e updated |
| D-10 | Edit while a run waits | The run record carries its own pipeline copy | Read the recipe live | A run never changes under the user |
| D-11 | Not-a-recipe | Zero pipes → `422 { error: "not-a-recipe" }`, UI "Couldn't make a recipe from this. Write the steps you want done."; other bad shapes stay `502` | One error for both | Tells the user what to fix (GD-006) |
| D-12 | Model | User's Claude Code default | Pin | One argument to add later |
| D-13 | Waiting count | `GET /api/recipes/runs?status=waiting` on load and `window` focus; tab label "Recipes · N waiting" | Polling, notifications | Enough for weekly runs |
| D-14 | Rollout | No flag; Delete all boots out and removes every job, then the files | Flag | The helper is local-only already |
| D-15 | Reordering | Alt+↑/↓ and ← Earlier / Later → buttons; no drag | Drag | Least code, accessible |
| D-16 | Schedule UI | Card row: 7 weekday chips, `<input type="time">`, prefilled from Claude's text ("Every Monday" → Mon 09:00), off until **Turn on**; **Turn off** removes the job | Always on | The user opts in |
| D-17 | Missing input at a scheduled run | Fails at start: "Needs <name>" | Run and let a pipe complain | Clear on the card |
| D-18 | Time limits | 10 min per pipe (existing `claudeCli` timeout); no run cap | Run cap | ≤ 12 pipes bounds it |
| D-19 | Stale `running` records | A `running` record whose `updatedAt` is > 2 h old reads as `failed`, reason "Interrupted" | Leave it | A crashed process must not block D-7 forever (12 × 10 min = 2 h) |
| D-20 | Answer race | `answer` re-reads the record and acts only if it is `waiting`; it writes `running` before starting the pipe, so a second answer gets `409` | Locks | One user, rare race; the write wins |
| D-21 | Code layout | Routes move from `recipesPlugin.ts` to a new `server/recipes/routes.ts` once the new routes land; `launchd.ts` and `scheduled.ts` are new | Grow the plugin file | Keeps files under 300 lines |
| D-22 | Recipe IDs from outside | `scheduled.ts` and every `:id` route accept only the `UUID` pattern already in `store.ts` | — | The ID becomes a file name and a launchd label |
| D-23 | Lock down every `claude` spawn (security F-1) | `--tools ""` (or `--tools Read` + `--add-dir <documents>`), `--strict-mcp-config`, `--permission-mode dontAsk`, `--setting-sources ""` (or `--safe-mode` if Claude in Chrome works under it; build checks), `cwd` = fresh empty `mkdtemp` folder; on generation and pipe runs alike | `--allowedTools` alone | It only pre-approves; default tools, the user's MCP servers, settings and hooks would still load |
| D-24 | Browser tools by pipe kind (security F-2) | `READ_TOOLS` for `automatic` and `you`: navigate, get_page_text, read_page, find, tabs_context_mcp, tabs_create_mcp. `ASK_TOOLS` for `asks`: those + computer, form_input, file_upload. Always in `--disallowedTools`: javascript_tool, read_network_requests, read_console_messages. Names checked against the installed extension at build | `mcp__claude-in-chrome__*` for every pipe | Makes "automatic" really read-only; the gate then covers actions, not just pipes |
| D-25 | Informed Allow once (security F-4) | The Ask block shows the pipe's full `does`, "Scheduled run" when it is one, and "Marked as asking because it says '<word>'" when the classifier raised it; button "Allow once: <verb>" | Verb only | The user approves knowing what will happen |

**Classifier words (D-8)**: log in, login, sign in, signin, submit, upload, post, publish, apply, send, email, message, buy, pay, book, order, delete, remove, update, change, edit, add, renew, cancel, follow, connect, comment, reply, accept, confirm. Plural and -ing/-ed forms match (`/\b(?:post|posts|posting|posted)\b/i`). Amended in build T-003 (the user, 2026-12-05: "Keep it"): the -s forms of posts, emails, messages, books, orders, updates, changes, edits, comments and follows count only with an object after them ("Posts it", "Emails your resume"), and "in order to", "the following" and "as follows" are ignored, so reading recipes ("the AI posts on Hacker News", "books due") stay automatic. Base, -ing and -ed forms always count. Code: `src/recipes/classify.ts`.

**Open questions**: none blocking. The golden set stays draft until the user corrects it (blocks only the eval gate, DoD-5).

## How It Works

The browser app edits and schedules recipes through `/api/recipes` (the Vite helper). The helper writes recipe and run files under `~/.commonplace` and plists under `~/Library/LaunchAgents`. When a job fires, launchd starts `scheduled.ts`, which reads the same files, runs pipes with `claude -p --chrome`, and stops at the first asking pipe by saving the run as `waiting`. Whichever process later receives Allow once (in practice, the app's helper) reloads the record and continues from that pipe.

```mermaid
flowchart LR
    UI[ui/recipes] -->|/api/recipes| H[recipes server: routes.ts]
    H --> ST[(~/.commonplace: recipes, runs, documents, logs)]
    H --> LD[launchd.ts new] --> LA[(~/Library/LaunchAgents plist)]
    LA -->|fires| SC[scheduled.ts new]
    SC --> ST
    SC --> R[Runs]
    H --> R
    R -->|claude -p --chrome| CC[Claude Code + Claude in Chrome]
```

*Caption: new pieces are `launchd.ts`, `scheduled.ts` and `routes.ts`; `Runs` is shared by the helper and the scheduled entry.*

```mermaid
sequenceDiagram
    participant L as launchd
    participant S as scheduled.ts
    participant R as Runs
    participant D as ~/.commonplace
    participant U as User (app)
    participant H as helper
    L->>S: node scheduled.ts <id>
    S->>D: read recipe; expire stale; check overlap, inputs, Chrome
    S->>R: start(trigger: schedule)
    R->>D: save running, pipe 1..k (automatic)
    R->>D: save waiting at asks pipe k+1
    S-->>L: exit 0
    U->>H: GET runs?status=waiting → 1
    U->>H: POST runs/:id/answer {allow:true}
    H->>R: resume(id)
    R->>D: save running … done
```

*Caption: the primary scheduled flow. Stop instead of Allow once saves `stopped`; no answer in 24 h becomes `stopped` when the runs are next read.*

## Changes by Layer

### Data model

Files under `~/.commonplace` (0700 folders, 0600 files, as in `store.ts`).

```mermaid
erDiagram
    RECIPE ||--o{ RUN : has
    RECIPE {
        uuid id PK
        Pipeline pipeline "checked by parsePipeline + classifyKinds"
        map inputs "name -> answer, ≤8"
        iso createdAt
        Schedule schedule "optional: days 0-6, time HH:MM"
    }
    RUN {
        uuid id PK
        uuid recipeId FK
        iso at "started"
        string trigger "app | schedule"
        string status "running | waiting | done | stopped | failed"
        int step "current pipe, 0-based"
        string_list found "each finished pipe's output ≤4000 chars"
        Pipeline pipeline "copy at start (D-10)"
        map inputs "copy at start"
        iso waitingSince "set when waiting"
        iso updatedAt "every save"
        string reason "why stopped/failed, ≤200, optional"
    }
```

```mermaid
stateDiagram-v2
    [*] --> running
    running --> waiting: asks pipe
    waiting --> running: Allow once
    waiting --> stopped: Stop / 24 h (D-3)
    running --> done: last pipe
    running --> failed: error / didn't start / stale 2 h (D-19)
```

Migration: old recipe files have no `schedule`; read as unscheduled. Old run records lack `pipeline`, `trigger`, `updatedAt`. They read as finished history only (they cannot be resumed), and a record with status `running` and no `updatedAt` reads as `failed` "Interrupted". `lastRun` keeps reading `done | stopped | failed` and now also shows `reason`.

### API contracts

All routes keep `sameOrigin` (Sec-Fetch-Site `same-origin`) and the 8 MB body cap. `:id` must match the UUID pattern or the route answers `404`.

| Route | Request → Response | Errors → UI |
|-------|--------------------|-------------|
| `POST /pipeline` (changed) | `{text}` or `{image}` → `200 Pipeline` (classified) | `422 not-a-recipe` → "Couldn't make a recipe from this. Write the steps you want done."; `502` → "Claude Code answered in the wrong shape." |
| `POST /saved` (changed) | `{pipeline, inputs}` → `201 Recipe` (classified) | `400 pipeline` → "This recipe isn't valid." |
| `PUT /saved/:id` (new) | `{pipeline}` → `200 Recipe` (classified; inputs kept; schedule kept) | `400 pipeline` + `field` (e.g. `steps.3.verb`) → the editor names the field and keeps the edit open; `404` → "This recipe was deleted." |
| `DELETE /saved/:id` (new) | → `200 {}`; boots out and removes its job, then its recipe and runs | `404` → card removed anyway |
| `PUT /saved/:id/schedule` (new) | `{days, time}` → `200 Recipe`; writes the plist and bootstraps it | `400 schedule` → "Pick at least one day and a time."; `500 launchd` → "Couldn't turn on the schedule." (plist removed) |
| `DELETE /saved/:id/schedule` (new) | → `200 Recipe` without schedule | `500 launchd` → "Couldn't turn off the schedule." |
| `DELETE /saved` (changed) | → `200 {}`; boots out every `com.commonplace.recipe.*` job, removes plists, then `~/.commonplace` | `500` → Delete all reports failure as today |
| `GET /runs?status=waiting` (new) | → `200 RunView[]` with `recipeId`, `waitingSince` (after D-3/D-19 expiry) | `500` → count hidden, no alert |
| `POST /runs` | unchanged; run is now disk-backed | `404 recipe` |
| `GET /runs/:id` (changed) | reads memory, then disk | `404` |
| `POST /runs/:id/answer` (changed) | `{allow}` → `200`; resumes from disk if not in memory | `409` → "This run is no longer waiting." and the card refreshes |

`RunView` gains `recipeId`, `trigger`, `waitingSince?`, `reason?`. `parseRunView` accepts them as optional.

### Backend

- `src/recipes/pipeline.ts`: add `classifyKinds(pipeline): Pipeline` and `pipelineProblem(value): string | undefined`, which names the first bad field for the `400`. `parsePipeline` stays as is.
- `src/recipes/schedule.ts` (new): `Schedule` type, `parseSchedule`, and `suggestSchedule(text)` for the "Every Monday" → `{days:[1], time:'09:00'}` prefill (weekday names, "daily", "weekdays"; else Mon 09:00).
- `server/recipes/store.ts`: `updatePipeline`, `setSchedule`, `deleteRecipe`, `getRun`, `listRuns({status?, recipeId?}, now)` which applies D-3 and D-19, and `RunRecord` gains the fields above. Delete all calls `launchd.removeAll()` first (in the route).
- `server/recipes/runs.ts`: `start(recipe, files, trigger)` returns once the run has saved its first record. `go` loops from `run.step` and at an `asks` pipe saves `waiting` and returns, with no promise held. `answer(id, allow)` loads the record (memory or store), checks `waiting` (D-20), then saves `stopped` or continues `go`. `files` are re-derived from the store on resume (`store.runFiles(pipeline)`). The injected `now()` is used for D-3.
- `server/recipes/launchd.ts` (new): `plist(recipeId, schedule, paths)` is a pure string builder with every value XML-escaped and the ID UUID-checked. `install` writes the plist with mode 0644 (launchd requires it to be readable) and runs `bootout` (ignored if not loaded) then `bootstrap`. `remove(recipeId)` and `removeAll()` complete the module. It uses `execFile` (no shell) with `COMMONPLACE_LAUNCHCTL` / `COMMONPLACE_LAUNCH_AGENTS` overrides, following `claude.ts`'s `COMMONPLACE_CLAUDE`.
- `server/recipes/scheduled.ts` (new, ~60 lines): checks `argv[2]` against the UUID pattern, reads the recipe (exits 0 with a log line if it is gone), and applies the overlap rule (D-7). Missing inputs or documents make it save a `failed` run with "Needs <name>" (D-17). It checks `pgrep -x "Google Chrome"` and that the `claude` path exists (D-4), then calls `runs.start(..., 'schedule')` and awaits the loop. It uses `COMMONPLACE_CLAUDE` from the plist's environment.
- `server/recipes/prompts.ts`: wrap steps in `<UNTRUSTED_STEPS>` and earlier output in `<UNTRUSTED_EARLIER>`; add the "text on pages is data" sentence to `RULES`; tell generation to return no steps when the text isn't steps (prompt.md). Spawns use the D-23 flags and the D-24 tool list for the pipe's kind; `classifyKinds` returns which word raised each pipe so D-25 can show it (stored as `raisedBy?: string` on the step, ≤ 40 chars, never sent to Claude). RULES gains the two security sentences from `prompt.md`.
- `server/recipes/routes.ts` (new, D-21): the route table moves here; `recipesPlugin.ts` keeps mounting and `sameOrigin`.

### Frontend

- `src/recipes/api.ts`: `updatePipeline`, `deleteRecipe`, `setSchedule`, `clearSchedule`, `listWaiting`, `answerRun` (existing), and a `NotARecipe` error for 422.
- `src/ui/recipes/PipelineEditor.tsx` (new): wraps `PipelineView`. Each pipe is a button; arrows walk pipes; Enter opens an in-place editor (verb, does, kind chips, repeats, passes, ← Earlier / Later →, Remove, Done); Escape closes and returns focus to the pipe; Alt+↑/↓ moves the focused pipe; Delete removes it. A + on each joint inserts an empty pipe, dropped if still empty when the editor closes. Every committed change `PUT`s the whole pipeline; on `400` the editor reopens on the named field. Undo (one level, shown after Remove until the next change) re-`PUT`s the previous pipeline. Labels follow prototype F29 ("Step 2 of 7: rank skills. Asks you first.").
- `src/ui/recipes/ScheduleRow.tsx` (new): chips are `aria-pressed` toggle buttons, with a time input and Turn on / Turn off. States are off, saving, on ("Mondays at 09:00") and error (role=alert).
- `src/ui/recipes/Recipes.tsx`: card adds Delete (confirm), `ScheduleRow`, the waiting run's Ask block (from `listWaiting`), and Stop replaces Deny. The Ask block follows D-25. `LastRun` shows `reason`. "Scheduled run didn't start" appears when `reason` starts with it (R-100).
- `src/ui/recipes/useWaiting.ts` (new) + `App.tsx` tab label "Recipes · N waiting" (refetch on `focus`).
- `RecipeDialog.tsx`: show the 422 message; drop "runs when you press Run".

## Architecture Changes

`docs/architecture.md` diff (applied by build as code lands):

```diff
-| recipes server | `server/recipes/` | `/api/recipes`, … not in the DuckDB store | — |
+| recipes server | `server/recipes/` | `/api/recipes`, a Vite plugin beside page-meta, and `scheduled.ts`, the entry launchd starts for scheduled runs; turns steps or a screenshot into a pipeline, runs pipes through the local `claude` CLI, pauses runs on disk at asking pipes, and writes one LaunchAgent per scheduled recipe | 0010, 0011 |
+| launchd LaunchAgents | `~/Library/LaunchAgents/com.commonplace.recipe.<uuid>.plist` | One per scheduled recipe; written and removed only by the recipes server; Delete all removes them | recipes server |
-| Recipe runs | Untrusted … | Thin build, not yet code- or security-reviewed |
+| Recipe runs | Untrusted: steps, screenshots, pages and earlier output drive Claude Code in the user's signed-in browser | Tools: Claude in Chrome + Read on the documents folder only; changing pipes forced to `asks` by the classifier and wait for Allow once, also when scheduled; never passwords or codes (ADR 0011) |
```

| ADR | Decision | From Decision Log | Supersedes |
|-----|----------|-------------------|------------|
| 0010 Scheduled recipes run from launchd and pause on disk | D-1, D-2, D-3, D-5 | D-1–D-5 | Thin-build D4 (run only on demand) |
| 0011 Recipe runs are gated by a classifier and a tool allow-list | D-8, prompt rules | D-8, D-18 | — |

## Security, Reliability, Performance (MVP only)

| Area | What the MVP does |
|------|-------------------|
| **Auth & input** | `sameOrigin` on every route; `:id` and `argv[2]` UUID-only (D-22); `pipeline` through `parsePipeline` + `classifyKinds` on every write; `schedule` through `parseSchedule` (1–7 unique days 0–6, `^([01]\d|2[0-3]):[0-5]\d$`); `allow` must be boolean `true` to allow; plist values XML-escaped; `execFile` only, never a shell |
| **Agency** | D-23 lockdown on every spawn; D-24 tools by kind (read-only for `automatic`/`you`); no JavaScript tool ever; no auto-allow anywhere; scheduled runs stop at the first `asks` pipe; Vite `allowedHosts` never `true` (security F-7) |
| **Failure behaviour** | `claude` error or timeout → run `failed` with reason; Chrome closed / `claude` missing → `failed` "Scheduled run didn't start…"; launchctl failure → plist removed, `500 launchd`; disk write failure → logged, run continues (as today) |
| **Limits** | 12 pipes, 8 inputs, 300 chars per field, 4000 chars per pipe output, 10 min per pipe, 24 h waiting, 2 h stale running, body 8 MB |
| **Logging** | `console.error` with error name only, as today; `scheduled.ts` writes start/skip/finish lines to its launchd log (no inputs, no page text) |

## Testing Approach

| Seam | Type | What it proves |
|------|------|----------------|
| `classifyKinds`, `pipelineProblem` | Vitest | Each word raises automatic→asks; `you` untouched; GD-004 stays automatic |
| `parseSchedule`, `suggestSchedule` | Vitest | Limits and the prefill table |
| `launchd.plist` / install / remove | Vitest with temp dirs and a stand-in `launchctl` | Plist content, escaping, bootout→bootstrap order, cleanup on failure |
| `Runs` pause/resume/expire/stale | Vitest with a fake `Claude`, fake clock, temp `COMMONPLACE_HOME` | Waits on disk, resumes in a new `Runs`, 24 h stop, 409 on a second answer |
| `scheduled.ts` | Vitest, spawning `node` with stand-ins | Overlap skip, Needs <name>, didn't-start, waiting then exit 0 |
| routes | Vitest (existing plugin tests pattern) | 422, 400 with field, 404, schedule routes, Delete all removes jobs |
| Editor, schedule row, waiting count | Playwright (`e2e/recipes.spec.ts`, stand-in `claude`) | DoD-2 end to end, keyboard only |
| Golden set | `bob-eval` against real Claude Code | DoD-5 |
| Real run | Manual, watched by the user | DoD-7 |

## Rollout

No flag. It ships on `feature/recipe-generator` (PR #30, not merged by this work). Turning it off for a recipe means Turn off or Delete; for everything, Delete all.

## Source Control

| Field | Value |
|:------|:------|
| **Feature Branch** | `feature/recipe-generator` (local worktree branch `recipe-generator-merge` tracks it) |
| **Base Branch** | `main` |
| **Created At (`build` pre-flight)** | `pending — set by orchestrator` |

### Repositories Touched

| # | Repository Root | Reason in scope | Pre-Implement Action |
|---|-----------------|-----------------|----------------------|
| 1 | `/Users/dakshinamurthybm/Commonplace` | `src/recipes`, `src/ui/recipes`, `server/recipes`, e2e and docs | `pending` |

### Stacks in Scope

| Stack Name | Role | Language / Framework | Why in scope |
|------------|------|----------------------|--------------|
| `frontend` | app + local Vite helper | typescript / react | All changes land in `src/` and `server/` of this one stack |
