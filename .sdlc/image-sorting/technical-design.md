# Image classification — Technical Design

> Written for the engineer who will build it, readable in 15–20 minutes. Spec: [`feature-spec.md`](./feature-spec.md) (R-008 amended by D-10). Grill log: [`conversation-design.md`](./conversation-design.md). Prompts: [`prompt.md`](./prompt.md).

| Field | Value |
|:------|:------|
| **Author / Reviewers** | Claude / the user |
| **Issue** | #31 |
| **Status** | Draft (in review) |
| **Feature flag** | None (D-8) |

## TL;DR

- **Building**: after OCR, the store server queues each Upload or Folder watch screenshot draft for one locked-down `claude -p` run that returns its type (content, recipe, prompt set, unclear or ignored), prompts, title and tags. It replaces today's title-and-tag run (D-1).
- **MVP flow**: the Upload dialog shows "Reading text…", then "Classifying…", then opens the draft ("Claude classified this as a recipe…"). **Make a recipe** turns its Text into a pipeline; Save in Review makes the recipe and keeps the draft.
- **Shaping decisions**: one run at a time in the store server, 30 s each, polled every 2 s while busy (D-2, D-9). `classification` and `prompts` columns on `draft` and `note` (D-3). A tool-less `prompt` pipe kind amends ADR 0011 (D-6).
- **Security review (D-29..D-36, approved 2026-12-05)**: `prompt` pipes are tool-less by construction and never feed later pipes; only the server writes `classification`; the classifier gets the recipes' lockdown flags; every `ignored` leaves an audit line.
- **Failure**: no `claude`, a timeout, a wrong shape, `unclear` or a server restart → **Not classified** with **Retry**. `ignored` deletes the draft. A no-text image never stays a draft.
- **Blocking open questions**: none for build. GD-001..GD-016 are labelled by the user; GD-017..GD-029 await the user's labels (Q-1, before `eval-plan`).

## MVP Scope

| In the MVP | Deferred (not in MVP) |
|------------|-----------------------|
| Combined classify run, store queue, restart sweep (R-001, R-006, R-008, R-010) | Changing the type by hand (spec round 1) |
| Status line and list label (R-002), Retry (R-007), type line on notes (R-100) | Retry or Make a recipe on a kept note (OQ-6) |
| Make a recipe (R-003), Keep as prompts and prompt blocks (R-004), `prompt` pipes (R-005) | "Show ignored" with Keep anyway (OQ-9) |
| Ignored: no text found (R-009) and looks unsafe (R-012) in Upload and Folder watch | A filter by type |
| Keep before classification cancels it (R-101) | Pinning a model (D-24) |
| `tooling/evalClassify` and the golden gate (R-011) | Server-sent events or held requests (D-9) |

No new dependencies, services, flags or analytics.

## Decision Log

The user settled D-1 to D-14 in the grill (2026-12-05, rounds 1–3: "Yes to all", "Yes. Agree to all", "Yes to all"). D-15 to D-28 are defaults this design added. D-29 to D-36 come from the security review (F-N), approved by the user 2026-12-05 ("Approve D-29–D-36"). An amended row says "amended by D-NN"; the later row wins.

| # | Decision | Chosen | Rejected alternative | Why |
|---|----------|--------|----------------------|-----|
| D-1 | Runs per screenshot | One locked-down run returns `{type, prompts, title, tags}`. It replaces `suggest.ts`'s run, and `suggestStatus` merges into `classification` | Two runs | Half the runs and waits (OQ-3, SC-004) |
| D-2 | Queue | In the store server: one run at a time, 20 pending. `claude.ts` gains a per-call timeout (30 s here) | Client queue like `ocrQueue.ts` | Survives reloads. One queue for all tabs. *Amended by D-32, D-35* |
| D-3 | Storage | `classification` (waiting, classifying, content, recipe, prompt-set, not-classified) and `prompts` on `draft` and `note` via `ALTER TABLE`; Keep copies them. NULL: a row from before (no line). `ignored` never stored | Separate table | `suggest_status` pattern (`schema.ts:68`) |
| D-4 | Upload dialog | Stays open ("Reading text…", "Classifying…"), then opens the draft or says "Ignored: no text found" / "looks unsafe". Cancel discards | Close at once | It can say Ignored only once it knows (OQ-1) |
| D-5 | Folder watch summary | "Added N…" at once, updated per file with Ignored (name, reason). Its `folder_file.note_id` stays NULL; the file is untouched | Wait for all | Fast Sync; not read again |
| D-6 | `prompt` pipe kind | 4th in `STEP_KINDS`, never keyword-raised (like `you`). No `--chrome`, `--tools ''`, Prompt 2, `watchStepTools([])`. Amends ADR 0011. One pipe per prompt, built on the server with no Claude call | Generator picks kinds | No browser for screenshot text (SC-002). *Amended by D-29* |
| D-7 | Eval | `tooling/evalClassify/` with a shared `tooling/evalShared/` run-and-report module (`evalRecipes` passes its folder). Exact labels, no LLM judge | Copy `evalRecipes` | Second caller (R-011) |
| D-8 | Flag | None; Not classified is the degraded mode | Flag | Local, single user |
| D-9 | Client side | `POST /drafts/:id/classify` queues and answers 202. Inbox, Upload and Sync poll every 2 s only while a draft is waiting or classifying | Held requests; SSE | ~6 connections per host. SSE has no second use. *Amended by D-35* |
| D-10 | Interruptions (R-008 amended) | Server start turns waiting and classifying drafts not-classified. A reload interrupts nothing. `failInterruptedOcr`'s re-ask goes | Re-queue | Visible. Retry is one click |
| D-11 | Prompt not in text | Dropped (whitespace collapsed). None left → Not classified | Reject answer | Keeps the good prompts (SC-005). *Amended by D-36* |
| D-12 | Keep while waiting or classifying | Cancels the job. The note has no classification | Wait | R-101 |
| D-13 | Running `prompt` pipes | No Allow once. Each shows its own answer and passes nothing on. The joint reads "nothing passed on" | Chain answers | Prompts stand alone. Nothing to gate. *Amended by D-30* |
| D-14 | Make a recipe fails | 422 or a failure leaves the draft unchanged and shows an alert. The note and recipe are made only after the pipeline returns | Keep note anyway | Nothing half-done (spec R-003 amended) |
| D-15 | `/classify` rules | Only a `screenshot` draft, OCR done or failed, classification NULL or not-classified. Body `{ text? }`: Retry sends the current Text, else `ocr_text`. Cut to 4000 | Any draft | One entry point for first run, OCR failure and Retry (OQ-2, OQ-4). *Amended by D-31*: no `text` body |
| D-16 | Learning of Ignored | The classification read checks the draft, else an in-memory list of the last 200 ignored ids (lost on restart) | Store `ignored` | D-3. Route per D-35 |
| D-17 | No text found | The client discards the draft after OCR. Every server discard also sets `folder_file.note_id` NULL | Server check | Reuses Discard. No Claude call |
| D-18 | Who writes classification | Only the queue. PATCH keeps only ocrText, urls, ocrStatus, title, fetchStatus, tags | Trust the client | A tab can't fake a type past the guard (R-012). *Amended by D-31*: every writer |
| D-19 | Not-classified wording | One message, "Not classified: Claude couldn't classify this image. Retry, or keep it as a plain note." The server logs the reason | Reason column | Prototype v1 has one line. *Amended by D-32*: reason codes |
| D-20 | Title and tags | From any in-shape answer but `ignored`, with `suggest.ts`'s checks; edited fields stay (`useOcrFill`). `suggest_status` left unused | Drop column | No migration |
| D-21 | Prompt pipe shape | `verb` "Prompt N", `does` = the prompt (≤ 2000 for `prompt`, else 300), `passes` "". First 12 prompts (`MAX_STEPS`), with a hint. `PIPELINE_SCHEMA` keeps three kinds | Raise `MAX_STEPS` | Claude can't generate `prompt` pipes |
| D-22 | Make a recipe flow | `makePipeline` → New recipe's **Review** step (exported from `RecipeDialog.tsx`) → Save makes the recipe, keeps the draft → Recipes | Save blind | Inputs answered once. Cancel leaves the draft |
| D-23 | Keep as prompts | `POST /keep { fields, asPrompts }`. Both Keeps copy `classification`; only `asPrompts` (also Make a recipe from a prompt set) copies `prompts` | New route | One keep path (M-10). *Amended by D-31*: copied from the draft's columns, never `fields` |
| D-24 | Model, cap | The user's default model (as `suggest.ts`, recipe-generator D-12). 4000 characters (`server/recipes/routes.ts:148`) | Pin | OQ-8 |
| D-25 | Authorisation | Store Host and JSON rules (`server.ts:13-19`). `/classify` also needs `Sec-Fetch-Site: same-origin` (403). `:id` a UUID (400) | As other routes | It spends paid runs. *Amended by D-36*: header on every store write |
| D-26 | Cancel mid-run | The child is not killed. The result is dropped because the draft is gone or no longer `classifying` | Abort signal | ≤ 30 s wasted, less code. *Amended by D-32*: slot held until `close`; killed on stop |
| D-27 | Editor kinds | `PipelineEditor` offers a Prompt chip. The classifier runs on save. Away from `prompt`, `does` ≤ 300 and the keyword classifier apply (F-15) | Hide it | Toward `prompt` only removes tools |
| D-28 | Modules | `server/store/classifyAnswer.ts` (args, schema, pure checks), `classifyQueue.ts`, `classify.ts` (start, apply, sweep). `suggest.ts` is deleted | Grow `suggest.ts` | One concept each, < 300 lines. *Amended by D-34* (wrapper) |
| D-29 | Tool lockout by construction | `argsFor(pipeline, i, ctx)` returns `{ args, allowed }`. `prompt` → `promptStepArgs` (`--tools ""`, `--no-chrome`, no `--allowedTools`, Read or `files`), `allowed = []`. `browserTools`, `toolsFor`, `stepArgs` throw on `prompt`. `--chrome` only in `stepArgs` (test); one real run shows no tools | Branch by convention | Today's defaults give Chrome and Read: fail-open (F-1, SC-002) |
| D-30 | No chaining | `earlier` skips `prompt` answers, in mixed recipes too | Trust D-13 | `run.found` fed them on (F-2) |
| D-31 | Server-written classification | Every draft or note writer picks named fields. `classification` and `prompts` come only from the queue and Keep's copy of the draft's columns (after the spread). `/classify` takes no `text`: Retry PATCHes `ocrText`, then POSTs. Apply needs id, job token and `classifying` | D-18 on PATCH only; client `text` | Three routes could forge it; check/use gap (F-3, F-7) |
| D-32 | Classifier spawn | `LOCKED_DOWN` flags (`--setting-sources ""`, `--safe-mode`, `--permission-mode dontAsk`); fresh `mkdtemp` cwd, removed after. SIGKILL plus the queue's own timer; `stdin` error handler; stop kills the child; a cancelled job holds its slot until `close`. Logs: reason code and draft id only | `SUGGEST_ARGS` flags | Hooks and CLAUDE.md reached it; EPIPE crash; stderr in logs (F-4, F-8, F-9) |
| D-33 | Ignored audit | `console.info`: draft id, source, time. No text or file name | Silent drop | No trace of a false Ignored (F-5) |
| D-34 | Wrapper | NFKC, drop `\p{Cf}`, cut raw to 4000, strip any `<…UNTRUSTED…>` shape until none, wrap in `<UNTRUSTED_TEXT_{nonce}>` (fresh per run, named in `-p`), closing reminder | Fixed tag | Entity, full-width, zero-width break-outs (F-6) |
| D-35 | Back-pressure | Capture feeds `/classify` at queue depth and re-offers a full answer. 3 failures in a row pause the queue 60 s; waiting drafts become Not classified. Polling reads `GET /drafts/classification?ids=` | Poll `listDrafts` | Bursts, a hung `claude`, full-text polls (F-10) |
| D-36 | Route and text hygiene | Handlers may return a status (202). `/classify` body cap 64 KB. `Sec-Fetch-Site: same-origin` on every store write (Q-3), as `recipesPlugin.ts:43-47`. `\p{Cf}` and controls (but newline, tab) stripped from prompts, title, tags before checks and storage | 200 only; header on `/classify` only | Hidden characters on the clipboard (F-11, F-13) |

**Open questions** (owner, and what each blocks):

| # | Question | Owner | Blocks |
|---|----------|-------|--------|
| Q-1 | Labels for GD-017..GD-029 | The user | `eval-plan` and the eval-gate task (not build) |
| Q-2 | Prototype questions 2–3 wording (OQ-7) | The user | `verify` sign-off |
| Q-3 | ~~Sec-Fetch-Site on every store write?~~ Yes (D-36) | `security` | Closed |
| Q-4 | Recovering a false Ignored (OQ-9) | The user, after use | Nothing (Deferred) |

## How It Works

OCR stays in the browser (ADR 0004). The store server's queue runs `claude -p` with no tools on the stored text and writes the answer, or deletes the draft on `ignored`; the client polls while busy. Make a recipe sends text to the existing generator, prompts to a new `prompt`-pipe builder.

```mermaid
flowchart LR
    UI[ui: Upload, Inbox, Sync] --> CAP[capture: OCR, then classify]
    CAP --> N[notes: /api/store calls]
    N -->|POST classify, GET classification?ids=| ST[store server: classify.ts, classifyQueue.ts new]
    ST -->|claude -p --tools '' stdin| CC[Claude Code]
    ST --> DB[(DuckDB draft, note)]
    UI -->|Make a recipe| R[recipes: /api/recipes/pipeline]
    R --> RS[recipes server: prompt pipes new]
```

*Caption: new pieces are the store's classify modules and the `prompt` pipe. Allowed dependencies are unchanged.*

```mermaid
sequenceDiagram
    participant D as Upload dialog
    participant C as capture
    participant S as store server
    participant Q as classifyQueue
    participant CL as claude -p
    D->>C: addImage(file)
    C->>S: POST /drafts (pending)
    C->>C: OCR (≤60 s) "Reading text…"
    alt no text
        C->>S: DELETE /drafts/:id
        C-->>D: Ignored: no text found
    else text or OCR failed
        C->>S: PATCH ocr fields, POST /drafts/:id/classify
        S->>Q: enqueue → 202 waiting
        Q->>CL: stdin <UNTRUSTED_TEXT_nonce>, 30 s
        CL-->>Q: {type, prompts, title, tags}
        Q->>S: write classification (or delete if ignored)
        loop every 2 s "Classifying…"
            C->>S: GET /drafts/classification?ids=
        end
        C-->>D: open draft, or Ignored: looks unsafe
    end
```

*Caption: Upload. Folder watch runs the same steps per file.*

## Changes by Layer

### Data model

```mermaid
erDiagram
    DRAFT {
        varchar classification "NULL | waiting | classifying | content | recipe | prompt-set | not-classified"
        varchar_list prompts "NULL unless prompt-set; 1-20 items, each <=2000"
    }
    NOTE {
        varchar classification "NULL | content | recipe | prompt-set | not-classified"
        varchar_list prompts "NULL unless kept as prompts"
    }
    FOLDER_FILE {
        varchar path PK
        varchar note_id "now NULLable: NULL when ignored or discarded"
    }
```

*Caption: new and changed columns only.*

```mermaid
stateDiagram-v2
    [*] --> waiting: POST classify
    waiting --> classifying: queue picks it
    classifying --> content
    classifying --> recipe
    classifying --> prompt_set
    classifying --> not_classified: fail, timeout, shape, unclear, no prompts left
    classifying --> [*]: ignored (draft deleted)
    waiting --> not_classified: queue paused (D-35), server restart
    classifying --> not_classified: server restart
    not_classified --> waiting: Retry
    waiting --> [*]: Keep, Discard, Delete all
```

*Caption: a draft's classification. Keep copies the final value to the note. A Keep while waiting or classifying copies NULL (D-12).*

Migration (`schema.ts`), all idempotent: `ALTER TABLE draft|note ADD COLUMN IF NOT EXISTS classification VARCHAR` and `… prompts VARCHAR[]`. Lists are written with `from_json`, as `tags` is (`draftsStore.ts:55-60`). Then `ALTER TABLE folder_file ALTER COLUMN note_id DROP NOT NULL`, guarded by `duckdb_columns().is_nullable` as `migrations.ts` guards the note rebuild; build checks it runs twice. Existing rows stay NULL.

Types: `Classification` and `Prompt` in `src/notes/types.ts` (Draft and Note gain `classification?`, `prompts?`; `suggestStatus` goes) and `draftOf`/`writeDraft`/`noteOf`/`writeNote`. `updateNote` keeps both columns (`notesStore.ts:95-104`).

### API contracts

Store routes use `server/store/routes.ts`'s router. Errors are `{ error }` (`RequestError`). Every store write (POST, PATCH, DELETE) needs Host, JSON and `Sec-Fetch-Site: same-origin`, else 403 (D-36). Handlers may return a status.

**`POST /api/store/drafts/:id/classify`** queues a classification of the draft's stored `ocr_text` (D-9, D-15, D-31). Request: `{}`, body cap 64 KB (D-36).

| Status | When | UI |
|---|---|---|
| 202 `{ classification: "waiting" }` | Queued | "Waiting to classify…" |
| 200 `{ classification: null, full: true }` | 20 pending | Nothing; capture offers it again when there is room (D-35) |
| 200 `{ classification: "not-classified" }` | Empty text, or queue paused after 3 failures (D-35) | Not classified + Retry |
| 400 | Non-UUID id, any body field, not a screenshot | Retry shows `useDraftForm`'s FAILED message |
| 403 | Cross-site, wrong Host, not JSON, no same-origin header | None (only another site gets it) |
| 404 / 409 | No draft / OCR pending, already queued or classified | Drafts re-read |
| 413 | Body over 64 KB | None |

**`GET /api/store/drafts/classification?ids=a,b`** → `{ [id]: Classification | null | "ignored" | "missing" }`, reading only the column, never the text (D-35). `ignored` comes from memory (D-16); `missing` means discarded, kept or lost in a restart. Any non-UUID id gets 400.

**Changed**: `POST /drafts`, `/drafts/import`, `PATCH /drafts/:id` and `/keep` pick named fields; a body's `classification` and `prompts` are ignored (D-31). `/keep` takes `{ fields, asPrompts? }` and cancels the job (D-12, D-23). `DELETE /drafts/:id` cancels and nulls `folder_file.note_id` (D-17). `POST /delete-all` runs `cancelAll()` first.

**`POST /api/recipes/pipeline`** adds `{ "prompts": string[], "title"?: string }`: 1–20 non-empty prompts of ≤ 2000 characters and a title of ≤ 200 (default "Prompts"). It returns 200 with ≤ 12 `prompt` pipes after `classifyKinds`, with no Claude call. A bad shape gets 400 `{ error: "prompts" }` (D-6, D-21). Make a recipe's alerts (D-14): 422 → the spec R-003 wording; 502/500 → "Couldn't make a recipe: Claude Code didn't answer. Try again."; helper down → `HELPER_MISSING`. The draft stays.

<a id="classify-answer-contract"></a>**Classify answer contract** (golden `schema_ref`): `CLASSIFY_SCHEMA` = `{ type: content|recipe|prompt-set|unclear|ignored, prompts: string(≤2000)[≤20], title: string ≤200, tags: string[1–5] }`. All four fields are required, with no others. `readClassification(printed, textSent)` first strips `\p{Cf}` and controls (but newline, tab) from prompts, title and tags (D-36), then handles each case:

- No answer or the wrong shape → not-classified, and nothing else is written.
- `unclear` → not-classified, but the title and tags are written.
- `ignored` → the draft is deleted and an audit line logged (D-33).
- `content` or `recipe` → its prompts are ignored.
- `prompt-set` → only prompts found in the text are kept (whitespace collapsed, deduplicated). If none are left, the draft is not-classified.

### Backend

- **`server/store/claude.ts`**: `Claude` becomes `(args, input, { timeoutMs, cwd, signal })` with SIGKILL, a `stdin` error handler and a reason code on failure; stderr never leaves it (D-32).
- **`classifyAnswer.ts`** (new, pure): `CLASSIFY_ARGS` = Prompt 1, the four-field schema, `--tools ""` and the `LOCKED_DOWN` flags (`server/recipes/prompts.ts:22`, D-32), copied because the store server may not import the recipes server; a test asserts they match. `stdinFor(text, nonce)` applies D-34 (its strip widens a copy of `withoutTag`, `prompts.ts:51-60`). Also `readClassification`, `cleanTags` (from `suggest.ts`) and `askClassifier(claude, text)`, shared by queue and eval.
- **`classifyQueue.ts`** (new): `new ClassifyQueue(claude, { timeoutMs: 30_000, maxPending: 20 })`: `enqueue(store, id)` → `'queued' | 'full' | 'paused'`, `cancel`, `cancelAll`, `stop`, `wasIgnored(id)`, a FIFO of 200 ignored ids. One job at a time, each with a token, its own timer and a fresh `mkdtemp` cwd (D-32); the breaker of D-35. Logs per D-32 (reason codes `missing`, `exit`, `timeout`, `shape`, `unclear`, `no-prompts`, `full`) and D-33.
- **`classify.ts`** (new): `startClassifying(store, queue, id)` reads `ocr_text` from the row and writes `waiting` (D-15, D-31). `applyClassification` writes in one transaction only if id, token and `classifying` match (D-26, D-31); `ignored` uses Discard's delete. `failInterruptedClassification(store)` runs in `main.ts` before `listen` (D-10).
- **`routes.ts`**: the queue beside `claude` (`:30`), the two routes in place of `/suggest` (`:49`), cancelling from keep, discard and delete-all, `queue.stop()` on server stop. Named-field writers (D-31): PATCH (D-18's list), `POST /drafts`, `/drafts/import` (`draftsStore.ts:49-56`, `importDrafts.ts`), `keepDraft`. **`server.ts`**: D-36's status, cap and header in `handle()` and `refused()`.
- **`draftsStore.ts`**: `keepDraft` (`:82-94`) sets the note's `classification` (NULL while busy) and, with `asPrompts`, `prompts` from the draft row after the `fields` spread (D-31). `discardDraft` (`:97-104`) nulls `folder_file.note_id`.
- **Recipes**: in `src/recipes/pipeline.ts`, `prompt` joins `STEP_KINDS` (`:7`), `GENERATED_KINDS` feeds `PIPELINE_SCHEMA` (`:56`), `stepProblem` (`:115`) allows `does` ≤ 2000 for `prompt` only. New `src/recipes/promptPipeline.ts` is the pure builder. `classifyStep` (`classify.ts:112-117`) leaves `prompt` alone; a test pins it. `makePipeline` (`routes.ts:147`) accepts `{ prompts }`. In `server/recipes/prompts.ts`, `argsFor` (D-29) is the only dispatcher; `promptStepArgs` uses Prompt 2, stream-json, `--append-system-prompt`, `LOCKED_DOWN`, `--tools ""` and `--no-chrome`. `runs.ts` `runPipe` (`:121-125`) calls only `argsFor`, passes `allowed` to `watchStepTools`, and builds `earlier` per D-30 (`:123`). The `asks` gate (`:104`) is unchanged.

### Frontend

- **capture**: `readScreenshotText` (`addImage.ts:50-54`) returns `{ ocrDone, outcome }`; `outcome` never rejects: `{ status: 'draft', classification }`, `{ status: 'ignored', reason }` or `{ status: 'gone' }`. No text → discard. Else `classifyDraft`, then `waitForClassification(id, { everyMs: 2000, signal })` (new `src/capture/classifyScreenshot.ts`), re-offering a `full` answer (D-35). `fieldsFor` (`:71-75`) drops `suggestStatus`; `suggest()` goes. `failInterruptedOcr` (`:14`) posts classify for OCR orphans (OQ-2).
- **notes**: `classifyDraft(id)` and `readClassifications(ids)` replace `suggestTitleAndTags` (`drafts.ts:62`). `keepDraft` gains `{ asPrompts }`.
- **Upload** (`UploadDialog.tsx:72-83`, `useUpload.ts:13-26`): phase as `role="status"`. Cancel aborts and calls capture's `discardDraft`. Ignored stays as `role="alert"` with the file name; else the draft opens.
- **Sync** (`SyncFolder.tsx:88-94, 116-121`): `SyncResult.readings` becomes `{ name, outcome }[]` (`syncFolder.ts:16`). The summary updates as outcomes settle ("Added N…", "Ignored: a.png: no text found; …", "Not read: …"), `role="alert"` once anything is ignored.
- **Inbox**: while a draft is waiting or classifying, `useDrafts` (`:48-73`) polls `readClassifications` every 2 s and reloads drafts only when one settles; it stops when idle and on unmount (D-35). New `ClassificationLine.tsx` (R-002 wording, `role="status"`); Not classified is `role="alert"` with **Retry** (PATCH `ocrText`, then POST, D-31). `ocrMessage` loses its suggest lines (`DraftReview.tsx:97-98`). New `PromptBlocks.tsx` (also in `NoteView.tsx`): text with **Copy** (`aria-label="Copy prompt N"`). New `useMakeRecipe.ts` runs D-22. Recipe drafts get **Make a recipe**; prompt-set drafts **Keep as prompts** and **Make a recipe**, with Keep as **Keep as note**. `draftLabels.ts` gets `classificationLabel`.
- **NoteView.tsx**: "Classified as a recipe / content / a prompt set" or "Not classified" (R-100), plus prompt blocks.
- **Recipes UI**: `KIND_LABEL` gets `prompt: 'Asks Claude'` with a `message-square` icon (`PipelineView.tsx:4,47-48`). A `prompt` joint reads "nothing passed on". `KIND_CHIPS` gets Prompt (`PipelineEditor.tsx:7-11`).
- **Privacy line** (`App.tsx:29`): "…to Claude, through your claude command, to classify it and suggest a title and tags…".

Everything is rendered as text (ADR 0006).

## Architecture Changes

`docs/architecture.md` diff (build applies it as code lands):

```diff
-| store server | `server/store/` | The DuckDB file: schema, transactions, the `/api/store` routes, the one-time import; asks the local `claude` CLI for a screenshot's title and tags (`suggest.ts`) | 0008 |
+| store server | `server/store/` | The DuckDB file: schema, transactions, the `/api/store` routes, the one-time import; classifies each screenshot draft's text with the local `claude` CLI (type, prompts, title, tags) in an in-memory queue, one at a time (`classify*.ts`), and drops a draft Claude marks unsafe | 0008, 0014 |
-| recipes server | … each locked down to its kind's browser tools … | 0010, 0011 |
+| recipes server | … each locked down to its kind's browser tools (a `prompt` pipe gets none) … | 0010, 0011 |
-| DuckDB `draft` | Captures awaiting review, with Claude's suggested title and tags, … |
+| DuckDB `draft` | Captures awaiting review, with Claude's classification, prompts, title and tags, … |
+| DuckDB `note` … | … a screenshot note keeps its classification and, when kept as prompts, its prompts |
-| DuckDB `folder_file` | Every folder file already read, with the draft or note it became, …
+| DuckDB `folder_file` | Every folder file already read, with the draft or note it became (NULL when it was ignored or discarded), …
-| Claude's suggestions | Untrusted | Only OCR text is sent, on stdin, with no tools; the answer is checked (title ≤200, 1–5 tags) before it reaches a draft |
+| Claude's classification | Untrusted | Only OCR text (≤4000 chars) is sent, on stdin inside a per-run <UNTRUSTED_TEXT_nonce>, with no tools and the recipes' lockdown flags, 30 s; the answer is schema-checked, prompts must appear in the text, and only the server writes it; `ignored` deletes the new draft and its image, never a note or the source file (ADR 0015) |
```

| ADR | Decision | From Decision Log | Supersedes |
|-----|----------|-------------------|------------|
| 0011 (amend) | `prompt` pipe kind: no tools, `--no-chrome`, `watchStepTools([])`, never raised by the classifier, never asks, never fed on. Dispatch is fail-closed. Generator schema excludes it | D-6, D-13, D-21, D-27, D-29, D-30 | — (it narrows tools, so it is an amendment) |
| 0015 (new; was 0014 before the merge with main) | Claude classifies screenshot text in a store-server queue, and its `ignored` answer drops a new draft. Text only, stdin, no tools, schema-checked, 30 s, restart → Not classified | D-1, D-2, D-3, D-9, D-10, D-16, D-18; amended by D-31, D-32, D-33, D-35 | — |

ADR 0004 (local OCR) stands. Issue #31's planned image-sending ADR is not needed (spec §7a #7). ADRs 0012–0013 belong to #33.

## Security, Reliability, Performance (MVP only)

| Area | What the MVP does |
|------|-------------------|
| **Auth & input** | Host, JSON and same-origin on every store write (D-36). UUID ids. `/classify` reads stored text, cut to 4000 (D-31). Named-field writers; only the server writes `classification` and `prompts` (D-31). Answers pass `CLASSIFY_SCHEMA` and `readClassification`; prompts must be in the text (SC-005). Rendered as text (ADR 0006) |
| **AI guard** | Nonce wrapper with break-outs stripped (D-34). No tools, MCP, slash commands, session, user settings, hooks or CLAUDE.md, empty cwd (D-32). `ignored` wins. ADR 0011 still gates Make a recipe (SC-006). `prompt` pipes: tool-less by construction (D-29), never fed on (D-30), checked at spawn and in the stream (SC-002) |
| **Failure behaviour** | `claude` missing, non-zero exit, 30 s timeout or output over 1 MB → not-classified. An early exit can't crash the store; 3 failures pause the queue (D-32, D-35). Restart → swept. Recipes helper down → `HELPER_MISSING`, draft unchanged |
| **Limits** | 30 s per run, one at a time, 20 pending. 4000 characters. ≤ 20 prompts of ≤ 2000. ≤ 12 prompt pipes. 2 s polling only while busy. Upload worst case 60 s + 30 s plus the queue |
| **Logging** | Reason code, exit code, draft id; an audit line per `ignored` (D-32, D-33). Never text, stderr, prompts, answers or file names |

## Testing Approach

| Seam | Type | What it proves |
|------|------|----------------|
| `classifyAnswer.ts` | Unit, one per GD case with a recorded answer | Contract rules (D-11, caps, tags). Args match `LOCKED_DOWN`, no image (R-010). One nonce tag pair (GD-023). `\p{Cf}` stripped (GD-028) |
| `classifyQueue.ts`, `claude.ts` | Unit, fake timers; stand-in recording argv, cwd, stdin | One at a time, fresh empty cwd. Timeout, full (22 drafts: 20 queue), breaker. Ignores-SIGTERM ends by the timer; exits-at-once doesn't crash. Cancel holds the slot; stale token dropped. Logs hold no text marker; `ignored` audit line |
| Store routes (`server.test.ts` pattern) | Request tests, `:memory:` store, `COMMONPLACE_CLAUDE` stand-in | Every status. `classification` or `prompts` sent to `POST /drafts`, `/import`, PATCH or `/keep fields` is not written. Keep copies (D-12, D-23). Discard nulls `folder_file`. Restart sweep. `ignored` removes draft and image. Cross-site, bad Host, no header, text/plain refused on `/classify` and `/delete-all` |
| `promptPipeline`, `classifyKinds`, `argsFor`, `runs.ts` | Unit, source grep | `prompt` never raised or paused; `--tools ""`, `--no-chrome`, no `--allowedTools` or Read even with documents; the three helpers throw on it; `--chrome` only in `stepArgs`. Chrome tools at init stop it. Mixed recipe passes no prompt answer. Prompt → Automatic with long `does` refused |
| capture, `useDrafts`, `ClassificationLine`, `PromptBlocks`, Upload, Sync | Vitest + Testing Library | No-text discard. Phases. Cancel. Polling stops when idle. Retry PATCHes then POSTs. R-002 wording and roles |
| E2E: `fake-claude.mjs` on "You classify items" and trigger words in the screenshot text (`FAKERECIPE`, `FAKEPROMPTS`, `FAKEUNSAFE`, `FAKEUNCLEAR`, `FAKESHAPE`, `FAKESLOW`, `FAKESLEEP`, `FAKEFAIL`; anything else is content); tools listed from flags | Playwright | DoD-1..3: recipe → Make a recipe; prompt set → Keep as prompts; fail → Retry; Ignored in Upload and Sync, file left in place |
| Build real run | One `prompt` pipe | Init lists no tools (D-29); stdin/`-p` order recorded (F-16) |
| `npm run eval:classify` | Real `claude`, golden set | The R-011 gate. Unlabelled cases reported, not gated |

## Rollout

No flag (D-8). Without `claude` on PATH every draft is Not classified and works as a plain draft. Old drafts and notes show no line.

## Spec and Prompt Edits

The design-review edits (spec R-003, R-005, R-010 / §7c; prompt.md, approved 2026-12-05) and the security-review prompt edits (D-34, Prompt 2's system line) are applied in their files.

## Source Control

| Field | Value |
|:------|:------|
| **Feature Branch** | `feature/image-classification` |
| **Base Branch** | `main` |
| **Created At (`build` pre-flight)** | `pending — set by orchestrator` |

### Repositories Touched

| # | Repository Root | Reason in scope | Pre-Implement Action |
|---|-----------------|-----------------|----------------------|
| 1 | Commonplace | App (`src/`), store and recipes servers (`server/`), eval tooling (`tooling/`), e2e stand-in, ADRs and architecture map | `pending` |

### Stacks in Scope

| Stack Name | Role | Language / Framework | Why in scope |
|------------|------|----------------------|--------------|
| `frontend` | app, plus its local servers and tooling | typescript / react (vitest) | `src/`, plus `server/` and `tooling/` (outside `source_dirs`, same vitest run) |

Out of scope: none (`frontend` is the only configured stack).
