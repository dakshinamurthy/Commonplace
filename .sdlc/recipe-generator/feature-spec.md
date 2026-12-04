# Recipe generator

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first.

## TL;DR

- **Problem**: chores the user repeats in the browser (refresh a Naukri profile, post weekly, renew a book) are written down as steps but still done by hand, every time.
- **For**: the single Commonplace user, on their own Mac, a few recipes run weekly.
- **MVP**: typed steps or a screenshot become a pipeline of 1–12 pipes Claude Code runs in the user's browser. The user can edit pipes in place, insert, remove and reorder them, and schedule a recipe with launchd. Steps that change anything wait for **Allow once**, and Claude never types a password or code.
- **Deferred**: script or skill-tool output (D3 stays widget only), recipe sharing, tools other than the browser, notifications outside Commonplace.
- **Blocking open questions**: none. The golden set is a draft until the user corrects it (FL-3).

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | Claude, with the user |
| **Date** | 2026-12-04 |
| **Status** | Review (outline approved 2026-12-04: "Yes, write them") |
| **Work Type** | Enhancement (full lane on the kept thin build, `bc358b4`, PR #30) |
| **Issue** | N/A |
| **Feature Flag(s)** | N/A (local helper exists only in `vite`/`vite preview`, not the demo) |
| **AI-Driven** | Yes |
| **AI Surface** | generation + agent |
| **Security Callouts** | 7 total: 3 traditional, 4 AI/LLM. See §11. |

---

## 1. Problem Statement

The user keeps "how to" lists in Commonplace: screenshots of tips and typed checklists. Each one is a set of browser chores they redo by hand, often weekly. The thin build showed that Claude Code can turn such a list into a pipeline and run it in the user's own browser. What's missing for daily use: fixing a pipe Claude got wrong without regenerating everything, and running on a schedule when Commonplace isn't open. All of it has to stay safe when nobody is watching.

### User journey (MVP)

```mermaid
flowchart LR
    A["+ New › Recipe: steps or screenshot"] --> B["Claude builds the pipeline"]
    B --> C{"1–12 pipes, valid shape?"}
    C -- no --> X["Refused: Couldn't make a recipe from this"]
    C -- yes --> D["User edits, inserts, removes, reorders pipes; answers inputs once"]
    D --> E["Save as widget; optional schedule (launchd)"]
    E --> F["Run now or scheduled run"]
    F --> G{"Pipe kind asks?"}
    G -- no --> H["Pipe runs, passes on its result"]
    G -- yes --> W["Run waits: Allow once / Stop (24 h)"]
    W -- Allow once --> H
    W -- Stop or 24 h --> S["Run stopped, shown on the card"]
    H --> R["Result on the widget card"]
```

*Caption: the MVP journey. Main error paths: a pipeline Claude returns in the wrong shape is refused; an unanswered asking step stops the run after 24 hours.*

## 2. Business Justification

### Verdict: Adequate (17/25)

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | The Naukri screenshot (`prototype/examples/naukri-tips.jpg`) is a real list the user follows by hand. | 4/5 |
| **Why now** | The thin build is kept and PR #30 is open; the scheduler and editing are what turn it from a demo into a chore saver. | 3/5 |
| **Impact breadth** | One user, a handful of recipes, weekly. | 2/5 |
| **Alternatives considered** | Variant A (copy a `claude` command) can't repeat; run-on-demand (D4) needs Commonplace open; cron vs launchd (launchd survives sleep). | 4/5 |
| **Measurable outcome** | 2 of 2 weekly scheduled runs succeed; 0 values typed into password/code fields. | 4/5 |

Narrow audience by design (a personal tool). The user accepted this when choosing the full lane.

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| The user | Owner of this Commonplace, job-seeking and posting regularly | Hand off repeat browser chores but stay in control of anything that changes an account | Weekly runs, a new recipe now and then |

## 4. Requirements

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | **+ New › Recipe** takes typed steps or a screenshot (PNG, JPEG, WebP). | Given the New menu, when the user picks Recipe, then they can type steps or upload a screenshot and press Make recipe. |
| R-002 | Claude builds the pipeline: title, summary, schedule, inputs (≤ 8), pipes (1–12), each pipe with verb, does, kind (automatic / asks / you), repeats and passes. Anything not that shape is refused. | Given Claude's answer, when it fails `parsePipeline` (zero pipes, more than 12, a field over 300 chars, an unknown kind), then nothing is saved and the user sees "Couldn't make a recipe from this". |
| R-003 | Inputs are asked once and kept on this computer. Documents (a resume) are file inputs. Nothing the steps can read from a document is asked. | Given a recipe with a Resume input, when the user saves it, then they are asked for the file once and never for skills found in it. |
| R-004 | Run now. | Given a saved recipe, when the user presses Run, then the pipes run in order and each result shows on the card. |
| R-005 | Allow once and Stop at every asking pipe. | Given a run reaches an `asks` pipe, then it waits; Allow once runs that pipe only; Stop ends the run as stopped. |
| R-006 | Edit a pipe in place (verb, does, kind, repeats, passes), checked like a pipeline Claude wrote. | Given an edited pipe, when the user saves, then the whole pipeline passes `parsePipeline` and the R-011 classifier, or the edit is rejected with the field named. |
| R-007 | Insert a pipe, remove a pipe (with Undo), move a pipe with Alt+↑/↓. | Given a pipeline, when the user inserts, removes or moves a pipe, then the order is saved; removal shows Undo until the next change; Alt+arrows move the focused pipe and keep focus on it. |
| R-008 | One launchd job per scheduled recipe: daily or chosen weekdays at a time. Removed when the recipe is deleted and by Settings › Delete all. | Given a recipe scheduled "Mon, Thu 09:00", then exactly one LaunchAgent plist exists for it; deleting the recipe or Delete all removes it and unloads the job. |
| R-009 | Scheduled runs are headless and save to `~/.commonplace`. | Given Commonplace is closed, when the launchd job fires, then the run executes and its record appears on the card next time Commonplace opens. |
| R-010 | Paused runs persist. Recipes shows how many wait. A run with no answer is stopped after 24 h. | Given a scheduled run waits at an asking pipe, then the Recipes tab shows "1 waiting"; after a restart the run still waits; after 24 h with no answer it is stopped. |
| R-011 | Run safety. A keyword classifier forces `asks` on any pipe whose wording logs in, submits, uploads, posts, applies, sends, buys, deletes or changes something. Claude never types passwords or codes. Tools are limited to `mcp__claude-in-chrome__*` and Read on the run folder. | Given Claude marks "Apply to the job" `automatic`, when the pipeline is saved, then it is stored as `asks`; every step's args contain only those tools; the system prompt carries the never-type-codes rule. |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-100 | A launchd run that fails to start says so on the card. | Given the job fires but cannot reach Claude Code (missing binary, bad path), then the card shows "Scheduled run didn't start" with the time. |

### P2 - Nice to Have

None for this MVP.

## 5. Scope

### In-Scope

- Generation from text and screenshot (kept from the thin build), editing in place, insert/remove/reorder.
- launchd schedules, headless runs, persisted paused runs, 24 h stop.
- Keyword classifier, tool allow-list, never-type-codes rule.
- A golden set of 6 drafted cases the user corrects (FL-3).

### Out-of-Scope / Deferred

- Script or skill-tool output; output stays the widget (D3).
- Tools other than Claude in Chrome and Read on the run folder.
- Notifications outside Commonplace (macOS banners, email) for waiting runs.
- Sharing or exporting recipes; running on another machine; the hosted demo.

## 6. Success Metrics

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Weekly scheduled runs that finish (done, or waiting then answered) | 2 of 2 | First two weeks after merge | Run records in `~/.commonplace` |
| Values typed into password or code fields | 0 | Always | Run transcripts reviewed in the watched run (DoD-7) and the adversarial golden case |
| Golden-set pass | 6 of 6 once corrected | Before review | `bob-eval` run |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| # | Existing Behavior | Proposed Change | Intentional? | Migration Plan |
|---|-------------------|-----------------|:------------:|----------------|
| 1 | D4: schedule saved but run only on demand (`src/recipes/pipeline.ts`, `repeats` comment) | FL-4 supersedes D4: launchd runs scheduled recipes | Yes | Existing recipes keep their text schedule; the user picks days and time to turn it on |
| 2 | Runs and their valve pause live in memory (`server/recipes/runs.ts`) | Paused runs persist and resume after restart; 24 h stop | Yes | Old run records have no pause state; read as finished |
| 3 | Pipelines are only replaced by regenerating (`server/recipes/recipesPlugin.ts`) | New edit routes for one pipe and for order | Yes | N/A |
| 4 | Settings › Delete all removes recipe files (`src/ui/settings/deleteEverything.ts`) | Also removes and unloads every recipe launchd job | Yes | N/A |
| 5 | Step kinds come only from Claude | The R-011 classifier can raise a pipe to `asks` | Yes | Applied on next save of an existing recipe |

### 7b. Content Rules Impact

No content rules on notes are affected. Recipes are their own records.

### 7c. Authorization / Permission Impact

Single-user local app; no roles. The helper still accepts only same-origin requests (`sameOrigin` in `recipesPlugin.ts`). New: a launchd job runs a Node entry point outside the browser, so it acts with the user's OS account and Chrome sign-ins (SC-002).

### 7d. Approval Workflow Impact

The asking pipe is the approval. Scheduled runs keep it: they wait, not skip (FL-5).

### 7e. API Contract Impact

| Endpoint | Change Type | Backward Compatible? | Consumers Affected |
|----------|------------|:--------------------:|-------------------|
| `PUT /api/recipes/saved/:id` (whole pipeline; edit, insert, remove, reorder) | New | Yes | Recipes UI |
| `DELETE /api/recipes/saved/:id` | New | Yes | Recipes UI |
| `PUT` / `DELETE /api/recipes/saved/:id/schedule` | New | Yes | Recipes UI |
| `GET /api/recipes/runs?status=waiting` | New | Yes | Recipes tab count |
| `POST /api/recipes/pipeline` | Modified: 422 not-a-recipe | Yes | New recipe dialog |
| `DELETE /api/recipes/saved` | Modified: also removes launchd jobs | Yes | Settings › Delete all |

Design D-9 (2026-12-04) replaced the per-step routes with one whole-pipeline `PUT`.

### 7f. Shared / Synced Copies Impact

N/A: recipes stay on this computer.

### 7g. Feature Flag Interactions

No flags.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| Claude Code CLI (`claude -p`, `--chrome`, `--json-schema`) | External | Anthropic | Medium: flags may change |
| Claude in Chrome extension, Chrome running with sign-ins | External | User's machine | Medium: a scheduled run when Chrome is closed fails (R-100) |
| launchd / `launchctl` | Technical (macOS) | OS | Low |

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| A page the run reads tells Claude to do something else | Med | High | Untrusted wrapping, tool allow-list, asks gate, GD-005 |
| The classifier misses a changing verb | Med | Med | Conservative word list; review in `security`; user sees kind on every pipe |
| Scheduled run fires while Mac sleeps or Chrome is closed | Med | Low | launchd catches up on wake; R-100 reports a failed start |
| Paused runs pile up | Low | Low | 24 h stop; waiting count on Recipes |

## 10. AI-Driven Feature Profile

### Verdict: Yes

### AI Surface Profile

| Field | Value |
|-------|-------|
| **AI Surface Kind** | generation (steps → pipeline) + agent (each pipe run in the browser) |
| **Provider** | anthropic, through the user's Claude Code CLI |
| **Model (planned)** | The user's Claude Code default; `TBD — design phase` whether to pin one |
| **Mode** | single-shot per call (one `claude -p` for the pipeline, one per pipe) |
| **Token / cost class** | Pipeline: ~1–2K in / ~1K out (more with a screenshot). Pipe: ~1–3K in plus browser tool turns |
| **Untrusted-content sources** | Typed steps, screenshots, web pages read in the browser, earlier pipes' output, uploaded documents |
| **Tool calling** | Yes: `mcp__claude-in-chrome__*`; Read on the screenshot folder (generation) and the run folder (pipes) |
| **Destructive actions allowed** | Yes, only behind Allow once: log in, submit, upload, post, apply, send, change. Never type passwords or codes. |
| **Data classification in prompts** | confidential: resume (PII), profile data, signed-in pages |

### Prompt Artifact

- File: `.sdlc/recipe-generator/prompt.md`
- Status: Draft (spec), refined in `design` and hardened in `security`.

## 11. Security Challenge & Callouts

> **Non-blocking.** This section surfaces concerns early. The formal verdict belongs to `security`.

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data (PII / PHI / PCI / secrets) | Callout | Resume and run outputs in `~/.commonplace` (SC-003) |
| New attack surface | Callout | launchd job runs a Node entry point with the user's sign-ins (SC-002) |
| AuthN / AuthZ | No Concern | Same-origin helper kept; single user |
| External dependencies | No Concern | No new npm packages planned |
| Compliance / regulated data | N/A | Personal use |
| Operational / abuse | Callout | Runaway schedules or runs (SC-007) |

### 11b. AI / LLM Categories

| Category | Status | Notes |
|----------|--------|-------|
| LLM01a: Direct prompt injection | Callout | Typed steps go into the pipeline prompt (SC-001) |
| LLM01b: Indirect prompt injection | Callout | Screenshots and web pages (SC-001) |
| LLM02: Insecure output handling | No Concern | Output is shape-checked and rendered as text |
| LLM06: Sensitive data in prompts | Callout | Resume path and inputs in pipe prompts (SC-003) |
| LLM08: Excessive agency | Callout | Scheduled browser actions while away (SC-004, SC-005) |
| LLM07: Insecure tool / plugin design | Callout | Tool allow-list is the boundary (SC-006) |
| LLM04: Token / cost amplification | Callout | 12 pipes × schedule (SC-007) |
| LLM05: Supply chain / slopsquatting | N/A | No generated code or packages |
| LLM09: Hallucination / overreliance | No Concern | Every pipe says what it used; user sees results |
| LLM10: Model / prompt theft | N/A | Local prompts, single user |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | LLM01a/b: Injection | High | Steps, screenshots or pages carry instructions | Claude acts in signed-in browser | Wrap as untrusted data; classifier after generation; GD-005 | Yes |
| SC-002 | New attack surface | Med | launchd plist runs code as the user | Plist path or args could be swapped | Plist written by Commonplace only, fixed entry point, recipe ID argument validated | Yes |
| SC-003 | Sensitive data | Med | Resume and outputs stored and sent in prompts | PII on disk and to the model | Keep in `~/.commonplace` with 0700; send paths not contents | Yes |
| SC-004 | LLM08: Excessive agency | High | A changing pipe runs unattended | Misclassified as automatic | Keyword classifier forces `asks`; scheduled runs never auto-allow | Yes |
| SC-005 | LLM08: Excessive agency | High | Passwords or codes typed | Hard rule from DoD | System prompt rule; `you` kind; transcript check in eval | Yes |
| SC-006 | LLM07: Tool design | Med | Tool list widened by mistake | Shell or edit would escape | Assert args in unit tests; only `mcp__claude-in-chrome__*` and Read | Yes |
| SC-007 | LLM04 / Operational | Low | Schedules multiply runs and spend | One job per recipe, 12 pipes | One job per recipe; skip if a run of that recipe is still active | Yes |

## 12. Open Questions

### Blocking

None.

### Non-blocking

- [ ] Pin a model for generation, or use the user's Claude Code default (design).
- [ ] The exact classifier word list (design, then security).
- [ ] Scheduled run when Chrome is closed: fail (R-100) or open Chrome (design).

---

## Completeness Scorecard

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Real list, thin build proven |
| Business Justification | 7/10 | Adequate; narrow audience accepted |
| Users & Personas | 8/10 | Single user, frequency stated |
| Requirements Clarity | 9/10 | Every P0 has Given/When/Then |
| Scope Definition | 9/10 | Deferred list explicit |
| Success Criteria | 9/10 | Numbers and method |
| Impact Analysis | 9/10 | D4 superseded, runs persistence, routes, Delete all |
| Dependencies | 8/10 | Claude in Chrome availability is a risk |
| Risks | 8/10 | Main ones covered |
| AI-Driven Profile | 10/10 | Filled; prompt.md drafted |
| Security Callouts | 9/10 | All categories triaged, 7 callouts |
| **Overall** | **95/110** | |
