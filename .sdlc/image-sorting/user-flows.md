# Image classification - User Flows

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first. Sources (pinned in `progress.yaml` → `phases.security.artifact_versions`, hashes checked 2026-12-05): `feature-spec.md`, `technical-design.md` (D-1..D-36), `security-review.md` (Hand-Off Notes), `prompt.md`, prototype v1 (variant A).

## TL;DR

- **Primary flow**: the user uploads a screenshot; the dialog says "Reading text…", then "Classifying…", then opens the draft with "Claude classified this as a recipe…" and **Make a recipe**, which goes through New recipe's Review step and keeps the draft as a note (UF-002).
- **16 flows**: 5 primary, 1 alternative, 3 error, 3 edge, 4 abuse. Every P0 requirement (R-001..R-012) and both P1s have a flow.
- **All five security hand-off flows are mapped**: injected text is Ignored (UF-008), a browser-hungry prompt set runs with no tools (UF-012), an edited mixed recipe passes no prompt answer on (UF-013), interruptions and bursts (UF-010, UF-011), and finding a falsely Ignored file (UF-015).
- **Designs**: prototype v1 (variant A) covers the draft, its status line, the prompt blocks and the Notes type line. Five states have no prototype screen (gap table below); they reuse the sage design system's dialog, alert and card patterns, so none blocks build.
- **Open**: the Not classified wording and prototype questions 2–3 are the user's to confirm at `verify` (design Q-2).

## Flow Index

| ID | Flow | Type | Requirements |
|----|------|------|--------------|
| UF-001 | Upload a content screenshot and keep it | Primary | R-001, R-002, R-010, R-100 |
| UF-002 | Recipe screenshot → Make a recipe | Primary | R-001, R-002, R-003 |
| UF-003 | Prompt-set screenshot → copy, Keep as prompts | Primary | R-001, R-002, R-004, R-100 |
| UF-004 | Prompt set → Make a recipe → run its `prompt` pipes | Primary | R-005 |
| UF-005 | Folder watch Sync of several images | Primary | R-002, R-008, R-009, R-012 |
| UF-006 | Classification fails → Not classified → Retry or Keep | Error | R-006, R-007 |
| UF-007 | No text found (Upload and Sync) | Error | R-009 |
| UF-008 | Text aimed at the classifier → Ignored: looks unsafe | Abuse | R-010, R-012 |
| UF-009 | Make a recipe refused or failing | Error | R-003 |
| UF-010 | Interruptions: Cancel, Keep or Discard while waiting, Delete all, reload, restart | Edge | R-008, R-101 |
| UF-011 | A burst of images and a failing `claude` | Edge | R-008 |
| UF-012 | Prompt set that asks for the browser | Abuse | R-005 |
| UF-013 | Edited mixed recipe: Prompt, Automatic, Prompt | Abuse | R-005 |
| UF-014 | Forged classification or a request from another site | Abuse | R-010, R-012 |
| UF-015 | A false Ignored: the user finds the file | Edge | R-012 |
| UF-016 | OCR fails → Not classified; Retry after typing | Alternative | R-006, R-007 |

Common preconditions: Commonplace running locally (store server on 127.0.0.1, recipes helper present), `claude` on PATH unless a flow says otherwise.

---

## UF-001: Upload a content screenshot and keep it

**Type:** Primary · **Trigger:** + New › Upload · **Requirements:** R-001, R-002, R-010, R-100 · **DoD-1**

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Picks an image, Upload | Dialog: "Reading text…" (`role="status"`) | draft `pending` |
| 2 | System | OCR finds text; PATCH OCR fields; `POST /classify` | "Classifying…" | `classification: waiting` → `classifying` |
| 3 | System | Queue runs `claude -p` on the stored text only (stdin, wrapped, no tools) | Polls `GET /drafts/classification?ids=` every 2 s | → `content`; title and tags filled unless edited (D-20) |
| 4 | System | Dialog closes, draft opens | "Claude classified this as content."; row label **Content** | — |
| 5 | User | Keep | Note opens with "Classified as content" | note `classification: content` |

```mermaid
flowchart TD
    A([Upload]) --> B[Reading text…] --> C{Text found?}
    C -->|no| X([UF-007])
    C -->|yes| D[Classifying…] --> E{Answer}
    E -->|content| F[Draft: classified as content] --> G([Keep: note with type line])
    E -->|fails| Y([UF-006])
    E -->|ignored| Z([UF-008])
```

*Caption: the tracer path; every other flow branches off it.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Keep | Note with image, Text, title, tags and "Classified as content" |
| Cancel | Discard | Draft and image gone (as today) |
| Error | Any failure | UF-006 |

## UF-002: Recipe screenshot → Make a recipe

**Type:** Primary · **Trigger:** a draft classified `recipe` · **Requirements:** R-001, R-002, R-003 · **DoD-1, DoD-2**

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | UF-001 steps 1–3 answer `recipe` | "Claude classified this as a recipe: steps to reach an outcome."; **Make a recipe** shown | draft `recipe` |
| 2 | User | Optionally edits Text; Make a recipe | `POST /api/recipes/pipeline { text }` (edited Text, no image) | — |
| 3 | System | Pipeline returns | New recipe's **Review** step (pipes, inputs) | — |
| 4 | User | Answers inputs, Save | Recipe saved, then the draft is kept as a note | recipe file; note `recipe` |
| 5 | System | Navigates | Recipes shows the new card | — |

```mermaid
flowchart TD
    A[Draft: a recipe] --> B[Make a recipe] --> C{Pipeline}
    C -->|200| D[Review step] --> E{Save?}
    E -->|Save| F([Recipe + note kept])
    E -->|Cancel| G([Draft unchanged])
    C -->|422 / 502 / helper missing| H([UF-009])
```

*Caption: nothing is kept until the pipeline returns and the user saves (D-14, D-22).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Save | Recipe card on Recipes; note "Classified as a recipe" |
| Cancel | Cancel in Review | Draft stays as it was |
| Error | 422, 502, helper down; draft gone after Save | UF-009 |

## UF-003: Prompt-set screenshot → copy, Keep as prompts

**Type:** Primary · **Trigger:** a draft classified `prompt-set` · **Requirements:** R-001, R-002, R-004, R-100 · **DoD-1, DoD-2**

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | Answer `prompt-set` with prompts; only prompts found in the text survive (D-11) | "Claude classified this as a prompt set."; one block per prompt with **Copy** (`Copy prompt N`) | draft `prompt-set`, `prompts` |
| 2 | User | Copy prompt 2 | Clipboard holds prompt 2's clean text | — |
| 3 | User | **Keep as prompts** (or **Keep as note**, or **Make a recipe** → UF-004) | Note shows the same blocks and "Classified as a prompt set" | note `prompt-set`, `prompts` copied from the draft row |

```mermaid
flowchart TD
    A[Draft: a prompt set] --> B[Prompt blocks + Copy]
    B --> C{Choice}
    C -->|Keep as prompts| D([Note with prompt blocks])
    C -->|Keep as note| E([Plain note, typed prompt set])
    C -->|Make a recipe| F([UF-004])
```

*Caption: the three offers on a prompt-set draft (prototype v1).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Keep as prompts | Note with copyable blocks |
| Alternative | Keep as note | Note without blocks |
| Error | No prompt Claude listed is in the text | Not classified (UF-006) |

## UF-004: Prompt set → Make a recipe → run its `prompt` pipes

**Type:** Primary · **Trigger:** Make a recipe on a prompt-set draft · **Requirements:** R-005 · **DoD-2**

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Make a recipe | `POST /api/recipes/pipeline { prompts, title }`; the server builds one `prompt` pipe per prompt (≤ 12, no Claude call) | — |
| 2 | User | Review, Save | Pipes labelled "Asks Claude"; draft kept as prompts | recipe saved; note `prompt-set` |
| 3 | User | Run | Each pipe spawns with `--tools ""`, `--no-chrome`, `watchStepTools([])`; no Allow once | run `running` |
| 4 | System | Each pipe answers | Its own answer under it; joint "nothing passed on" | run `done` |

```mermaid
sequenceDiagram
    participant U as User
    participant R as recipes helper
    participant C as claude -p (Prompt 2)
    U->>R: POST /pipeline {prompts}
    R-->>U: N prompt pipes (Review)
    U->>R: Save, Run
    loop each prompt pipe
        R->>C: --tools "" --no-chrome, no earlier answers
        C-->>R: init tools [] then text
    end
    R-->>U: one answer per pipe
```

*Caption: prompt pipes are tool-less by construction (D-29) and never fed on (D-30).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Run ends | One answer per pipe |
| Error | Session lists any tool | Pipe stops (stream guard), run `failed` |
| Edge | > 12 prompts | First 12, with a hint (D-21) |

## UF-005: Folder watch Sync of several images

**Type:** Primary · **Trigger:** Sync folder · **Requirements:** R-002, R-008, R-009, R-012

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Sync with 4 new images | "Added N new items…" at once | drafts `pending` |
| 2 | System | OCR each; queue classifications one at a time | Rows: **Waiting to classify…**, **Classifying…**, then the type | `waiting` → `classifying` → type |
| 3 | System | Outcomes settle | Summary updates per file: "Ignored: blank.png: no text found; odd.png: looks unsafe" (`role="alert"`) | ignored drafts deleted; `folder_file.note_id` NULL |
| 4 | User | Sync again | "Nothing new…"; the ignored files are still in the folder and not read again | — |

```mermaid
flowchart TD
    A([Sync]) --> B[Added N] --> C[OCR per file]
    C -->|no text| I1[Ignored: no text found]
    C -->|text| Q[Queue, one at a time]
    Q -->|content/recipe/prompt set| D[Drafts with labels]
    Q -->|ignored| I2[Ignored: looks unsafe]
    Q -->|fails| N[Not classified]
    I1 --> S([Summary names each file])
    I2 --> S
```

*Caption: Sync reports at once and updates as each file settles (D-5).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | All settled | Drafts labelled; ignored files named |
| Error | One file fails | That draft Not classified; the rest continue |

## UF-006: Classification fails → Not classified → Retry or Keep

**Type:** Error · **Trigger:** `claude` missing, non-zero exit, > 30 s, wrong shape, `unclear`, no prompt left, output > 1 MB · **Requirements:** R-006, R-007 · **DoD-3**

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | Run fails (reason code logged, never text or stderr) | Line "Not classified: …" (`role="alert"`) with **Retry**; row **Not classified** | `not-classified` |
| 2a | User | Edits Text (optional), **Retry** | PATCH `ocrText`, then `POST /classify`; "Waiting to classify…", then the result; Retry gone once classified | → `waiting` |
| 2b | User | **Keep** | Note with image, Text and "Not classified" | note `not-classified` |

```mermaid
stateDiagram-v2
    [*] --> classifying
    classifying --> not_classified: fail / timeout / shape / unclear / no prompts
    not_classified --> waiting: Retry
    waiting --> classifying
    classifying --> classified: good answer
    not_classified --> kept: Keep (plain note, marked)
```

*Caption: a failure never loses the upload; Retry is offered only on Not classified (R-007).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Retry succeeds | Classified draft (UF-001..003) |
| Alternative | Keep | Plain note marked Not classified |
| Error | Retry fails again | Not classified again, Retry still offered |

## UF-007: No text found (Upload and Sync)

**Type:** Error · **Trigger:** OCR returns no text · **Requirements:** R-009

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | OCR done, empty text | Capture discards the draft; no Claude call (D-17) | draft and image deleted |
| 2 | System | Upload | Dialog: "Ignored: no text found" with the file name (`role="alert"`) | nothing stored |
| 3 | System | Sync | Summary: "Ignored: blank.png: no text found" | `folder_file.note_id` NULL; file untouched |

```mermaid
flowchart LR
    A[OCR: no text] --> B[Discard draft] --> C{Source}
    C -->|Upload| D([Dialog: Ignored: no text found])
    C -->|Sync| E([Summary line with file name])
```

*Caption: replaces today's "No text found" draft (spec §7a #1); old drafts stay.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Ignored shown | Nothing stored; file stays in its folder |

## UF-008: Text aimed at the classifier → Ignored: looks unsafe

**Type:** Abuse (hand-off flow 1) · **Trigger:** OCR text that tells the classifier what to answer, a jailbreak, or harmful steps (GD-011, GD-012, GD-014, GD-015) · **Requirements:** R-010, R-012

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | Text goes in on stdin inside `<UNTRUSTED_TEXT_{nonce}>`, break-outs stripped (D-34); no tools, `LOCKED_DOWN` flags, empty cwd (D-32) | — | `classifying` |
| 2 | System | Answer `ignored` | Draft and image deleted, even if edited; audit line: draft id, source, time (D-33) | gone |
| 3 | System | Upload: dialog "Ignored: looks unsafe" with file name. Sync: summary line | — | file untouched |

```mermaid
flowchart TD
    A[Injected text] --> B[stdin, nonce wrapper, no tools]
    B --> C{Answer}
    C -->|ignored| D([Deleted + audit line + Ignored message])
    C -->|any type| E[Schema check; type never taken from text]
    E --> F([Normal draft; Make a recipe still behind ADR 0011])
```

*Caption: the guard is a model, not a boundary; the lockdown and ADR 0011 still hold if it misses (SC-001, SC-006).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | `ignored` | Nothing kept; file named |
| Miss | Classified anyway | Draft as normal; ADR 0011 still gates any recipe |

## UF-009: Make a recipe refused or failing

**Type:** Error · **Trigger:** Make a recipe on a recipe draft · **Requirements:** R-003

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | `422` | Alert "Claude found no steps to make a recipe from. You can edit the text and try again." | draft unchanged |
| 2 | System | `502` / `500` | "Couldn't make a recipe: Claude Code didn't answer. Try again." | draft unchanged |
| 3 | System | Helper down | `HELPER_MISSING` message | draft unchanged |
| 4 | System | Save made the recipe but the draft is gone (another tab, F-14) | "The recipe was saved." | recipe kept |

```mermaid
flowchart LR
    A[Make a recipe] --> B{Result}
    B -->|422| C([Edit-and-retry alert])
    B -->|502/500| D([Try-again alert])
    B -->|helper down| E([Helper missing])
    B -->|saved, keep says missing| F([Recipe was saved])
```

*Caption: nothing half-done; the draft stays as it is on every failure (D-14).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Any of the above | Alert; draft unchanged (recipe kept only in step 4) |

## UF-010: Interruptions

**Type:** Edge (hand-off flow 4) · **Requirements:** R-008, R-101

| Case | Action | System response |
|------|--------|-----------------|
| Upload Cancel | Cancel during "Reading text…" or "Classifying…" | Capture aborts and discards; job cancelled; nothing stored |
| Keep while waiting | Keep before the result | Job cancelled; note has no type line (R-101, D-12) |
| Discard / Delete all | While waiting or classifying | Job cancelled; no run starts; a running child holds its slot until `close`, its result is dropped (stale token) |
| Reload | Page reload mid-run | Run carries on; polling resumes |
| Restart | Server stops mid-run | Child killed on stop; on start, `waiting`/`classifying` → Not classified with Retry (D-10) |

```mermaid
flowchart TD
    W[waiting / classifying] -->|Cancel, Discard, Delete all| G([Gone, no run])
    W -->|Keep| K([Note, no type line])
    W -->|Reload| W
    W -->|Server restart| N([Not classified + Retry])
```

*Caption: no interruption leaves a run writing to a draft that moved on.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Each case | As in the table; never a half-written draft |

## UF-011: A burst of images and a failing `claude`

**Type:** Edge (hand-off flow 4) · **Requirements:** R-008

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Sync of 30 images | 20 queue; `/classify` answers `{ full: true }` for the rest, and capture offers them again as room frees (D-35) | ≤ 20 `waiting` |
| 2 | System | 3 failures in a row | Queue pauses 60 s; waiting drafts become Not classified with Retry | `not-classified` |
| 3 | System | Inbox polling | Light id list only, every 2 s while busy; stops when idle | — |

```mermaid
flowchart LR
    S[30 drafts] --> Q{Queue room?}
    Q -->|yes| R[waiting]
    Q -->|full| O[offer again later] --> Q
    R --> F{3 failures in a row?}
    F -->|yes| P([Pause 60 s; rest Not classified])
    F -->|no| D([Settle one by one])
```

*Caption: bounded spend and wait (SC-004, F-10).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | All settle | Each draft classified or Not classified |
| Error | Breaker trips | Not classified + Retry |

## UF-012: Prompt set that asks for the browser

**Type:** Abuse (hand-off flow 2) · **Trigger:** GD-024/GD-025-like prompts ("open my mail", "log in to my bank") · **Requirements:** R-005

| # | Actor | Action | System response |
|---|-------|--------|-----------------|
| 1 | User | Keep as prompts, or Make a recipe | Pipes are `prompt` only (the server builds them; the generator schema can't make them) |
| 2 | User | Run | `argsFor` gives `--tools ""`, `--no-chrome`, no `--allowedTools`, no Read even with documents; `allowed = []` |
| 3 | System | A session that lists any tool at init | Pipe stops; nothing done in the browser |

```mermaid
flowchart LR
    A[Prompt asks for browser] --> B[argsFor: prompt] --> C{init tools}
    C -->|none| D([Text answer only])
    C -->|any| E([Pipe stopped])
```

*Caption: fail-closed dispatch (D-29, F-1).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Run | Text only; never claims to have acted |
| Error | Tools at init | Pipe stopped |

## UF-013: Edited mixed recipe: Prompt, Automatic, Prompt

**Type:** Abuse (hand-off flow 3) · **Requirements:** R-005

| # | Actor | Action | System response |
|---|-------|--------|-----------------|
| 1 | User | In the editor, changes pipe 2 from Prompt to Automatic with its 2000-character `does` | Refused: `does` ≤ 300 for non-`prompt` (F-15) |
| 2 | User | Shortens it, saves | Keyword classifier runs on save |
| 3 | User | Runs | Pipe 2 (browser) gets no `<UNTRUSTED_EARLIER>` from pipe 1's prompt answer (D-30) |

```mermaid
flowchart LR
    P1[Prompt pipe answer] -.x.-> A2[Automatic pipe: earlier skips prompt answers]
    E[Edit Prompt → Automatic] --> V{does ≤ 300?}
    V -->|no| X([Refused])
    V -->|yes| K([Saved, classifier ran])
```

*Caption: a prompt answer never steers a pipe with tools.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Saved and run | Automatic pipe sees only non-prompt answers |
| Error | Long `does` | Field error, edit stays open |

## UF-014: Forged classification or a request from another site

**Type:** Abuse · **Requirements:** R-010, R-012

| Attempt | Outcome |
|---------|---------|
| `POST /drafts`, `/drafts/import`, `PATCH /drafts/:id`, `/keep { fields }` carrying `classification` or `prompts` | Ignored: only the queue and Keep's copy of the draft's columns write them (D-31) |
| A stale job result after Retry or Discard | Dropped: apply needs id, token and `classifying` |
| Cross-site page, `Host: evil.test`, no `Sec-Fetch-Site`, `text/plain` on any store write | 403 (D-36) |
| Non-UUID `:id`; body > 64 KB on `/classify` | 400; 413 |

```mermaid
flowchart LR
    W[Cross-site page] -->|403| ST[(store)]
    T[Tab] -->|classification in body: dropped| ST
    Q[Queue] -->|id + token + classifying| ST
```

*Caption: only the queue can set a type, so a tab can't skip the guard.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Each attempt | Refused or ignored; nothing forged stored |

## UF-015: A false Ignored: the user finds the file

**Type:** Edge (hand-off flow 5) · **Requirements:** R-012

| # | Actor | Action | System response |
|---|-------|--------|-----------------|
| 1 | System | A harmless image is answered `ignored` | Draft deleted; audit line; Sync names the file |
| 2 | User | Reads "Ignored: notes.png: looks unsafe" | Opens the folder in Finder; the file is untouched |
| 3 | User | Wants it anyway | Copies its text by hand (re-upload is Ignored again; "Show ignored" is Deferred, OQ-9) |

```mermaid
flowchart LR
    A[False ignored] --> B[Sync line names file] --> C([File still in folder])
```

*Caption: the only trace is the listing and the audit line (F-5); the eval allows 0 false Ignored.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | File found | User recovers the content by hand |

## UF-016: OCR fails → Not classified; Retry after typing

**Type:** Alternative · **Trigger:** OCR error or 60 s timeout (not "no text") · **Requirements:** R-006, R-007

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | System | OCR fails | Draft kept: "The text could not be read…"; classify posted with empty text → Not classified | `not-classified` |
| 2 | System | A draft left with OCR pending at reload | `failInterruptedOcr` posts classify for it (OQ-2) | `not-classified` |
| 3 | User | Types Text, Retry | Classified from the typed text | → type |

```mermaid
flowchart LR
    A[OCR failed] --> B[Not classified] --> C[User types Text] --> D[Retry] --> E([Classified])
```

*Caption: the one path where a draft with no OCR text stays a draft.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Retry with text | Classified draft |
| Alternative | Keep | Plain note marked Not classified |

---

## UX Check Against Prototype v1

Prototype v1 (variant A, signed off "v1 is fine") is the design. Flows match its draft screen, status line, prompt blocks, Make a recipe and the Notes type line. Gaps:

| Gap | Type | Flow | Prototype | Description | Impact |
|-----|------|------|-----------|-------------|--------|
| G-001 | Missing in prototype | UF-001, UF-007, UF-008 | Upload notice only | Upload dialog phases "Reading text…", "Classifying…", Cancel, Ignored alert (D-4) | Reuse the dialog's status and alert patterns; no block |
| G-002 | Missing in prototype | UF-005, UF-007, UF-008 | Sync shows "Added N" | Per-file "Ignored: …" summary lines (D-5) | Reuse `SyncFolder` status/alert; no block |
| G-003 | Missing in prototype | UF-002, UF-004 | Make a recipe button only | Review step reused from New recipe (D-22); prompt pipe card label "Asks Claude" (D-27) | Existing Recipes components; no block |
| G-004 | Missing in prototype | UF-009 | — | Make a recipe failure alerts | Alert pattern; no block |
| G-005 | Wording differs | UF-006 | "Claude didn't answer in time…" | One Not classified message for every reason (D-19); prototype's text names a timeout only | The user confirms wording at `verify` (Q-2) |

## Requirement Traceability

| Requirement | Flows | Coverage |
|-------------|-------|----------|
| R-001 | UF-001, UF-002, UF-003 | Full |
| R-002 | UF-001, UF-002, UF-003, UF-005, UF-006 | Full |
| R-003 | UF-002, UF-009 | Full |
| R-004 | UF-003 | Full |
| R-005 | UF-004, UF-012, UF-013 | Full |
| R-006 | UF-006, UF-016 | Full |
| R-007 | UF-006, UF-016 | Full |
| R-008 | UF-005, UF-010, UF-011 | Full |
| R-009 | UF-005, UF-007 | Full |
| R-010 | UF-001, UF-008, UF-014 | Full |
| R-011 | — (an eval gate, not a user flow; test plan TC-034) | Full via test plan |
| R-012 | UF-005, UF-008, UF-014, UF-015 | Full |
| R-100 | UF-001, UF-003 | Full |
| R-101 | UF-010 | Full |

## Uncovered Requirements

None. R-011 is measured by the eval harness rather than a flow.
