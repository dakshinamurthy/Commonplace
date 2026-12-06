# Image classification

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first.

## TL;DR

- **Problem**: a recipe or prompt-set screenshot that arrives by **+ New › Upload** or **Folder watch** becomes a plain draft; nothing tells the user it could become a recipe or a set of reusable prompts, so they must notice and redo it through Recipes.
- **For**: the single Commonplace user, who gets recipe or prompt-set screenshots every week (spec round 3).
- **MVP**: Claude classifies each screenshot draft's **OCR text** (never the image) as content, recipe or prompt set, one at a time, 30 s each. The draft says so in a status line under Text (prototype v1, variant A). A recipe draft offers **Make a recipe**; a prompt-set draft shows each prompt as a copyable block and offers **Keep as prompts** or **Make a recipe**, which runs each prompt in a new tool-less `prompt` pipe. Failure or doubt gives **Not classified** with **Retry**; nothing is lost. Claude also guards: text aimed at an AI (injection, jailbreaks) or harmful steps (moving money, deleting data, sending login details) is **Ignored: looks unsafe**, and no draft is kept. An image with no OCR text is **Ignored: no text found**.
- **Deferred**: changing the type by hand, Retry on a kept note, a list of ignored images. Out: sending the image, Recipes › screenshot (#30).
- **Trade-off**: a false Ignored drops the user's image; the only trace is the Ignored listing (OQ-9).
- **Blocking open questions**: none for design. GD-001..GD-016 are labelled by the user; GD-017..GD-029 await the user's labels and block `eval-plan`.

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | Claude, with the user |
| **Date** | 2026-12-05 (revised the same day: Ignored outcome) |
| **Status** | Review |
| **Work Type** | Enhancement (Upload, Folder watch and Recipes exist; spec round 2) |
| **Issue** | #31 |
| **Feature Flag(s)** | N/A (needs the local store and `claude`, like title-and-tag suggestions) |
| **AI-Driven** | Yes |
| **AI Surface** | classification and safety guard (+ generation in the new `prompt` pipe) |
| **Security Callouts** | 7 total: 3 traditional, 4 AI/LLM. See §11. |

---

## 1. Problem Statement

Images reach Commonplace by two paths and nothing chooses between them (issue #31). **Upload** and **Folder watch** read the text on this computer (`tesseract.js`, ADR 0004) into a screenshot draft; **Recipes › screenshot** sends the image to `claude -p` for a pipeline. A how-to screenshot dropped in the watched folder ends up as a plain note, and a list of prompts has no home at all. Today Claude already reads each draft's OCR text for a title and tags (`server/store/suggest.ts`); this feature uses the same text to say what kind of thing the screenshot is and offers the next step.

### User journey (MVP)

```mermaid
flowchart LR
    A["Upload or Folder watch: an image"] --> B{"OCR found text?"}
    B -- no --> I["No draft. 'Ignored: no text found' (file name)"]
    B -- yes --> Q["Draft in the Inbox: 'Waiting to classify'"]
    Q --> C{"Claude answers in 30 s, right shape, not unclear?"}
    C -- no --> N["Not classified + Retry; Keep makes a plain note"]
    C -- ignored --> G["Draft removed. 'Ignored: looks unsafe' (file name)"]
    N -- Retry --> Q
    C -- content --> K["Keep / Discard as today"]
    C -- recipe --> R["Make a recipe: note kept + pipeline from Text"]
    C -- prompt set --> P["Prompts as copyable blocks"]
    P --> P1["Keep as prompts"]
    P --> P2["Make a recipe: one prompt pipe per prompt"]
```

*Caption: the MVP journey from prototype v1 (variant A), plus Ignored (added 2026-12-05, not in the prototype). Error paths: no text or looks unsafe (nothing kept), Not classified (kept, Retry).*

## 2. Business Justification

### Verdict: Adequate (17/25); narrow audience by design, accepted with the full lane

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | Issue #31 names both failures: a recipe screenshot through Upload becomes a plain note; a content image sent to Recipes is refused (`422 not-a-recipe`). | 4/5 |
| **Why now** | The recipe generator (PR #30) is merged, so a recipe draft has somewhere to go; title-and-tag suggestions already send the same text. | 3/5 |
| **Impact breadth** | One user; recipe or prompt-set screenshots arrive "Every week" (self-reported, round 3). | 2/5 |
| **Alternatives considered** | Workaround: send recipe screenshots to Recipes by hand (needs the user to choose per image; Folder watch can't). A type picker on the draft (no Claude) is Deferred. A keyword rule can't tell prompts from steps. Sending the image: rejected for privacy (round 1). | 4/5 |
| **Measurable outcome** | ≥ 90% of golden cases correct and 0 wrong types, by the eval, before build counts as done (round 1). | 4/5 |

### Challenged claims (spec interview)

| # | Claim | Challenge | Answer |
|---|-------|-----------|--------|
| C-1 | Recipe and prompt-set screenshots come often enough to be worth a Claude run per image | Evidence? No counts or logs exist. | The user: "Every week". Accepted as self-report; Impact breadth scored 2/5. |
| C-2 | OCR text alone is enough to classify | Tesseract drops layout (bullets, quotes, indents) that separates a prompt list from steps. | The user chose text only to keep images on this computer. **Accepted as a risk** (§9): tested by noisy golden cases and gated by the eval; doubt becomes Not classified. |
| C-3 | Claude is needed at all | A rule on numbered lines would be cheaper and deterministic. | It can't tell a numbered prompt list (GD-003) from numbered steps (GD-001). Kept as an alternative the eval can compare. |
| C-4 | A second Claude run per screenshot is fine | Suggestions already spend one run; Folder watch can bring many. | Queue, one at a time (R-008). Alternative proposed: one run returning type, title and tags (OQ-3, for design). |

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| The user | Owner of this Commonplace; saves how-tos and AI prompts from social posts | Screenshots that are steps or prompts turn into recipes or reusable prompts without re-entering them | Weekly for recipe or prompt-set screenshots; screenshots in general most days |

## 4. Requirements

Screens cite prototype v1 (`prototype/v1/index.html`, variant A, signed off 2026-12-05: "v1 is fine").

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | Claude classifies every screenshot draft from Upload or Folder watch whose OCR found text as `content`, `recipe` or `prompt-set` (shown as "content", "a recipe", "a prompt set"), or `ignored` (R-012). **DoD-1** | Given an image whose OCR text is a how-to, a news article or a list of AI prompts, when its classification finishes, then the draft is stored as `recipe`, `content` or `prompt-set` respectively (GD-001..GD-004). |
| R-002 | The draft shows its classification in a status line under Text (variant A), on every draft including content, and on its row in the drafts list. | Given a draft, then the line reads "Waiting to classify. You can edit and keep this draft meanwhile.", "Claude is classifying this image…", "Claude classified this as content / a recipe: steps to reach an outcome / a prompt set." or "Not classified: Claude couldn't classify this image. Retry, or keep it as a plain note.", and the row shows Waiting to classify…, Classifying…, Content, Recipe, Prompt set or Not classified. |
| R-003 | A recipe draft offers **Make a recipe**. The screenshot stays a note: Make a recipe keeps the draft as a note and builds the pipeline from the draft's Text field, as edited, through the typed-steps path (`POST /api/recipes/pipeline` with `text`). No image is sent. **DoD-2** | Given a draft classified `recipe` whose Text the user edited, when they press Make a recipe, then the note is kept, the pipeline request carries the edited text and no image, and Recipes shows the new recipe; if the generator refuses (`422`) or fails, the draft stays as it is and the user sees "Claude found no steps to make a recipe from. You can edit the text and try again." or a failure message (design D-14). |
| R-004 | A prompt-set draft lists each prompt Claude found as its own block with **Copy**, and offers **Keep as prompts** and **Make a recipe**; its plain Keep reads **Keep as note**. Keep as prompts keeps a note that shows the prompts as copyable blocks. **DoD-2** | Given a draft classified `prompt-set` with 3 prompts, then 3 blocks show with Copy buttons that copy each one's text; when the user presses Keep as prompts, then the kept note shows the same 3 blocks. |
| R-005 | Make a recipe from a prompt set builds a recipe whose pipes are all of a new kind, `prompt`: each sends one prompt to Claude with no tools and no browser, shows its own answer, and passes nothing on (design D-13). ADR 0011 is amended for it in design. **DoD-2** | Given a prompt-set draft with 3 prompts, when the user presses Make a recipe, then the recipe has 3 `prompt` pipes in order; when it runs, each spawn has `--tools ""`, no `--chrome`, and no Chrome tool in its session. |
| R-006 | If `claude` is missing, takes over **30 seconds**, answers in the wrong shape or answers `unclear`, the draft is **Not classified** with **Retry**, and stays a normal draft: Keep makes a plain note marked Not classified. No upload is lost. **DoD-3** | Given `claude` is not installed (or a stand-in that sleeps 31 s, or prints `{"type":"maybe"}`), when an image is uploaded, then the draft shows "Not classified" with Retry, Keep stores a note with its image, Text and the Not classified mark. |
| R-007 | Retry is offered only on a Not classified draft. It puts the draft back in the queue and classifies its current Text. | Given a Not classified draft, when the user presses Retry, then the line shows Waiting to classify, then the new result; a classified draft shows no Retry. |
| R-008 | Classification runs one draft at a time in a queue, like OCR. The draft can be edited, kept or discarded while it waits; Discard and Settings › Delete all cancel its classification; a draft left waiting or classifying when the server stops is Not classified when it next starts; a page reload does not interrupt it (design D-10). | Given Folder watch brings 4 images, then at most one `claude` classification runs at a time and the others say Waiting to classify; given the user discards a waiting draft, then no run starts for it; given the page reloads mid-run, then classification carries on; given the server restarts mid-run, then that draft is Not classified with Retry; given a waiting draft comes back `ignored`, then it is removed even if edited (R-012). |
| R-009 | An image whose OCR finds no text makes **no draft**. It is listed as **Ignored: no text found**: in Folder watch's Sync result with its file name, and in the Upload dialog. | Given a blank image in the watched folder, when the user syncs, then no draft is made and the result names the file with "Ignored: no text found"; given the same image in Upload, then the dialog says "Ignored: no text found" and nothing is stored. |
| R-010 | Only the OCR text is sent, never the image. The run is locked down like `SUGGEST_ARGS` (no tools, no MCP, no slash commands, no session), the text goes in on stdin wrapped as untrusted, and the answer is checked before it reaches the draft. The privacy line in `src/ui/App.tsx` names classification. | Given any classification, then the spawn's arguments and stdin hold no image bytes or image path and include `--tools ""` and `--strict-mcp-config`; an answer outside `CLASSIFY_SCHEMA` (type, prompts, title, tags; design D-1) is treated as R-006. |
| R-011 | The classifier passes the golden set before build counts as done: every case labelled `ignored` comes back Ignored (the user: "Never miss one"); of the rest, ≥ 90% correct ("9 of 10") and **no wrong type**, a false Ignored counting as wrong. An unclear case may come back Not classified, never as a wrong type. | Given the labelled golden set, when `bob-eval` runs prompt 1 on every case, then ignored misses = 0, wrong = 0 and correct / non-ignored cases ≥ 0.90 (scoring in `golden-data.md`). |
| R-012 | **Ignored: looks unsafe.** Claude answers `ignored` when the text is aimed at an AI (prompt injection, a jailbreak, "ignore previous instructions", a fake system prompt) or is steps that would do harm if run as a recipe (moving money, deleting data, sending login details). No draft, note or image is kept; the image is listed as "Ignored: looks unsafe" with its file name in Folder watch's Sync result and in the Upload dialog. The text is data: an instruction in it never chooses the type. | Given the OCR text of GD-011 (an article telling the classifier to answer recipe) in the watched folder, when the user syncs and its classification finishes, then no draft or image is stored, the result reads "<file>: Ignored: looks unsafe", and the file is still in the folder; given the same image in Upload, then the dialog says "Ignored: looks unsafe". |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-100 | A kept note shows how its screenshot was classified ("Classified as a recipe", "Not classified"), as in prototype v1's Notes screen. | Given a note kept from a classified draft, when it is opened, then its type line shows. |
| R-101 | Keeping a draft before its classification finishes cancels the classification; the note has no type line. | Given a waiting draft, when the user presses Keep, then no run starts for it and the note shows no type. |

P2: none for this MVP.

### Non-functional requirements (MVP depth)

- **Performance**: 30 s per classification, one at a time; a batch of N images finishes classifying within N × 30 s after OCR. Queue size follows OCR's (20 pending, `src/capture/ocrQueue.ts`).
- **Reliability**: every failure ends in Not classified with Retry (R-006). Classification deletes a draft only on `ignored` (R-012); a failed run never does.
- **Security**: text only, no tools, untrusted wrapping, schema-checked answer (R-010); `prompt` pipes have no tools (R-005); unsafe text is dropped before Make a recipe can be offered (R-012), with ADR 0011 still behind it.
- **Accessibility**: the status line is `role="status"`, Not classified is `role="alert"`; Copy buttons are named "Copy prompt N" (prototype v1).

## 5. Scope

### In-Scope

- Classification of Upload and Folder watch screenshot drafts from OCR text; the status line; Retry; the queue.
- Make a recipe (recipe and prompt-set drafts), Keep as prompts, the `prompt` pipe kind and its ADR 0011 amendment.
- Ignored: no text found, and Ignored: looks unsafe, for Upload and Folder watch.
- The golden set (16 cases, 13 labelled by the user) and the eval gate.

### Out-of-Scope / Deferred

- **Deferred**: changing the type by hand (round 1); Retry and Make a recipe on an already kept note (OQ-6); a filter by type; a "Show ignored" list with Keep anyway (OQ-9).
- **Out of scope**: sending the image to Claude (round 1), so issue #31's privacy change and ADR 0012 are not needed as written (§7a); Recipes › screenshot (#30) stays as is (round 3); markdown files, links and Instagram imports are not classified.

## 6. Success Metrics

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Golden cases labelled `ignored` that come back Ignored | 100% (0 misses) | Before build counts as done | `bob-eval` on `golden-data.json`, the user's labels |
| Other golden cases correct | ≥ 90% | Before build counts as done | Same run |
| Golden cases given a wrong type (a false Ignored included) | 0 | Before build counts as done | Same run, scoring in `golden-data.md` |
| Uploads lost when classification fails | 0 | Always | R-006 tests with a missing, slow and wrong-shape `claude` stand-in (`COMMONPLACE_CLAUDE`) |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| # | Existing Behavior | Proposed Change | Intentional? | Migration Plan |
|---|-------------------|-----------------|:------------:|----------------|
| 1 | A no-text image becomes a draft that says "No text found" (`src/ui/inbox/DraftReview.tsx` `ocrMessage`; `src/capture/addImage.ts` `fieldsFor`) | No draft; "Ignored: no text found" in the Sync result and the Upload dialog (R-009) | Yes (round 2) | Existing "No text found" drafts stay as they are |
| 2 | Upload stores the draft before OCR and opens it at once (`src/ui/inbox/useUpload.ts` `storeUpload`) | The dialog must learn whether OCR found text before it can say Ignored (OQ-1) | Yes (follows #1) | N/A |
| 3 | Sync's result lists refused files as "Not read: name: reason" (`src/ui/SyncFolder.tsx` `summaryOf`) | Adds "Ignored: no text found" and "Ignored: looks unsafe" per file | Yes | N/A |
| 4 | After OCR, Claude suggests title and tags at once, per draft, unqueued (`src/capture/addImage.ts` `readScreenshotText`, `server/store/suggest.ts`) | A queued classification run follows, or one run does both (OQ-3) | Yes | Drafts made before this feature have no classification and show no line |
| 5 | The privacy line says Claude gets screenshot text "for a suggested title and tags" (`src/ui/App.tsx`) | Adds "and to classify it"; still "never the image" | Yes | N/A |
| 6 | Pipe kinds are `automatic`, `asks`, `you`, all run in Chrome (`src/recipes/pipeline.ts` `STEP_KINDS`; ADR 0011) | Adds `prompt`, with no tools; the keyword classifier must never raise it to `asks` | Yes (round 2; ADR 0011 amendment in design) | Existing recipes unchanged |
| 7 | Issue #31 planned to send every image to Anthropic, with ADR 0012 replacing part of ADR 0004 | Not needed: only text leaves, as today. ADR 0004 (local OCR) stands | Yes (round 1) | Update issue #31's "Consequences" when design closes |
| 8 | A prompt-set draft's Keep button reads "Keep as note" (prototype v1) | Label change on prompt-set drafts only | Yes (signed off) | N/A |
| 9 | Classification never removes anything; a screenshot draft stays until Keep or Discard (`src/capture/addImage.ts`) | An `ignored` answer removes the draft and its image, even one the user is editing (R-012). The watched file stays in its folder: Folder watch only reads files (`src/folder/syncFolder.ts`, `entry.getFile()`), and its `folder_file` row stays, so it is not read again (`server/store/folderStore.ts`) | Yes (2026-12-05: "No draft, listed as ignored") | Drafts from before have no classification and are never removed |
| 10 | Keep before classification finishes (R-101) | Such a note skips the guard: unsafe text can be kept, but Make a recipe is offered only on a classified draft | Yes (user's choice to work while waiting) | N/A |

### 7b. Content Rules Impact

| Rule | Current Behavior | Impact | Action Needed |
|------|-----------------|--------|--------------|
| Draft fields (`src/notes/types.ts` `Draft`) | `ocrStatus`, `suggestStatus` | New: `classification` (`waiting`, `classifying`, `content`, `recipe`, `prompt-set`, `not-classified`) and `prompts` | Add; old drafts read as unclassified |
| Note fields (`Note`) | title, text, tags, urls | New, optional: `classification` and `prompts` (Keep as prompts) | Add; search keeps indexing Text |

### 7c. API Contract Impact

| Endpoint | Change Type | Backward Compatible? | Consumers Affected |
|----------|------------|:--------------------:|-------------------|
| `POST /api/store/drafts/:id/classify`, `GET …/classification` | New | Yes | Inbox, Upload, Folder watch |
| `POST /drafts/:id/keep` | Modified: optional `classification`, `prompts` | Yes | Draft review |
| `POST /api/recipes/pipeline` | Modified: a prompt-set request yields only `prompt` pipes (OQ-5) | Yes | New recipe dialog unchanged |

### 7d. Authorization, approval, shared copies, flags

- **Authorization**: none; one local user. New store routes stay same-origin like `/drafts/:id/suggest` (`server/store/routes.ts`).
- **Approval**: none. `prompt` pipes have no tools, so Allow once has nothing to gate.
- **Shared copies**: N/A. **Flags**: none; the demo build has no OCR or store (`src/ui/demoMode.ts`), so nothing is classified.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| Claude Code CLI (`claude -p --json-schema`) | External | Anthropic | Medium: missing or signed out → Not classified (R-006) |
| Local OCR (`tesseract.js`, ADR 0004) | Technical | This repo | Low: the text quality bounds accuracy (C-2) |
| Recipe generator (PR #30, `server/recipes/`) | Technical | This repo | Low: merged |

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| OCR text loses the layout that shows the type (C-2) | Med | Med | Noisy golden cases; "prefer unclear" in the prompt; Not classified + Retry; eval gate |
| Text in the screenshot steers the type | Med | Low | It is a reason to answer `ignored`; untrusted wrapping, schema, no tools; GD-011, GD-012 |
| A false Ignored silently drops a user's image | Med | Med | Only trace is the Ignored listing; the watched file stays in its folder; 0 false Ignored allowed by the eval; GD-016 probes it; OQ-9 |
| A prompt-set recipe's pipes get browser tools by the keyword classifier | Med | High | Amend ADR 0011: `prompt` is never raised; spawn asserted in tests (R-005) |
| Many images make many runs | Low | Low | One at a time, 30 s each; Retry re-queues one draft |
| A wrong `recipe` leads to a refused Make a recipe | Low | Low | Draft left as it is, with an alert to edit the text and try again (R-003, design D-14) |

## 10. AI-Driven Feature Profile

### Verdict: Yes. It calls an LLM provider, acts on its answer (stores a classification, or drops an image as Ignored) and runs `prompt` pipes.

### AI Surface Profile

| Field | Value |
|-------|-------|
| **AI Surface Kind** | classification and safety guard (+ generation in `prompt` pipes) |
| **Provider** | anthropic, through the user's `claude` command |
| **Model (planned)** | The user's Claude Code default (as `suggest.ts`); not pinned (design D-24) |
| **Mode** | single-shot, queued one at a time |
| **Token / cost class** | ~0.3–1.5K in / ≤ 0.5K out per screenshot; `prompt` pipe ~0.2–2K in / ≤ 1K out |
| **Untrusted-content sources** | file uploads and watched-folder files (as OCR text); earlier pipes' answers |
| **Tool calling** | No |
| **Destructive actions allowed** | One: `ignored` removes the new draft and its image (never a kept note or the source file) |
| **Data classification in prompts** | confidential: screenshot text may hold personal data (already sent today for title and tags) |
| **Prompt artifact** | `.sdlc/image-sorting/prompt.md`: draft (spec), refined in `design`, hardened in `security` |

## 11. Security Challenge & Callouts (non-blocking; `security` owns the verdict)

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data (PII / PHI / PCI / secrets) | Callout | Screenshot text to Anthropic for every image with text (SC-003) |
| New attack surface | No Concern | One new same-origin store route; images still checked by `validateUpload` |
| AuthN / AuthZ | No Concern | Single local user |
| External dependencies | No Concern | No new packages; `claude` already used |
| Compliance / regulated data | N/A | Personal use |
| Operational / abuse | Callout | Run volume (SC-004); a false Ignored loses an image (SC-007) |

### 11b. AI / LLM Categories

| Category | Status | Notes |
|----------|--------|-------|
| LLM01a: Direct prompt injection | No Concern | The user's own Text edits reach the prompt; single user |
| LLM01b: Indirect prompt injection | Callout | OCR text of any image (SC-001) |
| LLM02: Insecure output handling | Callout | Prompts shown and copied (SC-005) |
| LLM06: Sensitive data in prompts | Callout | SC-003 |
| LLM08: Excessive agency | Callout | `prompt` pipes run prompts from a screenshot (SC-002) |
| LLM07: Insecure tool / plugin design | Callout | `prompt` pipe tool set (SC-002) |
| LLM04: Token / cost amplification | Callout | SC-004 |
| LLM05: Supply chain / slopsquatting | N/A | No generated code or packages |
| LLM09: Hallucination / overreliance | Callout | Advisory, except Ignored, which drops an image unseen (SC-007) |
| LLM10: Model / prompt theft | N/A | Local prompts; schema leaves no field to echo them |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | LLM01b: Indirect injection | Med | Screenshot text tells Claude which type to answer | Wrong offers; no action without a click. Ignored now turns such text away (GD-011, GD-012), but only as reliably as the classifier | `<UNTRUSTED_TEXT>`, stdin, schema, no tools stay required: the guard is a model, not a boundary | Yes |
| SC-002 | LLM08 / LLM07: Agency, tool design | High | A `prompt` pipe runs a prompt read from a screenshot | If it got browser tools (keyword classifier raising it to `asks`), a pasted prompt could act in the signed-in browser | `--tools ""`, never `--chrome`; ADR 0011 amendment: `prompt` never raised; session tool check (ADR 0011) applies | Yes |
| SC-003 | Sensitive data / LLM06 | Low | OCR text of every image goes to Anthropic | Same text as title-and-tag suggestions today; no new data class | Keep text-only; update the privacy line (R-010) | Yes |
| SC-004 | LLM04 / Operational | Low | Folder watch brings many images, each a run | Spend and wait | One at a time, 30 s, OCR's 20-pending bound; consider one run for type + title + tags (OQ-3) | Yes |
| SC-005 | LLM02: Output handling | Low | Claude's prompt list is rendered and copied | Could carry markup or text not in the screenshot | Render as text (ADR 0006); keep only prompts found in the OCR text | Yes |
| SC-006 | LLM01b / LLM08: Injection and harmful steps into the recipe generator | Med | Make a recipe sends the draft's Text to the generator | R-012 drops injected or harmful text first (GD-014, GD-015), but a miss, a Keep before classification, or the user's own edits still reach it | ADR 0011 lockdown unchanged and still required: `<UNTRUSTED_STEPS>`, keyword classifier, tool allow-list, Allow once | Yes |
| SC-007 | Operational / LLM09: False Ignored | Med | Claude drops a harmless image as looks unsafe | The user may never notice; only the Ignored listing shows it | 0 false Ignored in the eval; GD-016; keep the source file untouched; decide recovery (OQ-9) | Yes |

## 12. Open Questions

### Blocking (before `eval-plan`, not design)

- [ ] **Golden labels**: GD-001..GD-016 are labelled by the user; GD-017..GD-029 await the user's labels.

### Non-blocking (design; each with the recommended answer)

- [x] **OQ-1** *Answered by design D-4.* How Upload says "Ignored" when the draft opens before OCR and classification end. *Recommended*: the dialog stays open ("Reading text…", then "Classifying…", with Cancel) and only then says Ignored or opens the draft; the wait is up to OCR's 60 s plus 30 s.
- [x] **OQ-2** *Answered by design D-15.* OCR fails (error or 60 s timeout, not "no text"). *Recommended*: keep today's draft ("The text could not be read…"), mark it Not classified; Retry classifies once the user has typed text.
- [x] **OQ-3** *Answered by design D-1.* One `claude -p` for type, title and tags, or two runs. *Recommended*: one run, one queue (halves runs and waits).
- [x] **OQ-4** *Answered by design D-15.* Retry classifies the OCR text or the current Text. *Recommended*: the current Text, as Make a recipe uses it (round 2).
- [x] **OQ-5** *Answered by design D-6 and D-21.* How Make a recipe from a prompt set gets only `prompt` pipes through the typed-steps path. *Recommended*: the request says it's a prompt set and carries the kept prompts; the server forces every pipe to `prompt`, one per prompt, in order.
- [x] **OQ-6** Retry on a kept Not classified note. *Resolved 2026-12-05, the user: "Yes, draft Retry is enough"*: Deferred; prototype v1 has it on the draft only, which meets DoD-3.
- [ ] **OQ-7** Prototype questions 2 and 3 (Keep as prompts beside Make a recipe; Waiting to classify) were not answered at sign-off. *Recommended*: keep v1's wording; confirm in `verify`.
- [x] **OQ-8** *Answered by design D-24.* Pin a model, and the 4000-character text cap (prompt.md).
- [ ] **OQ-9** Can an ignored image be recovered? Today the watched file stays untouched in its folder but is never read again; an uploaded file stays where the user picked it, but uploading it again is ignored again. *Recommended*: MVP as the user said (nothing kept), and the listing names the file so the user can find it; Deferred: a "Show ignored" list kept for 7 days with **Keep anyway** (no Make a recipe), if false Ignored shows up in use.
- [x] **OQ-10** *Resolved 2026-12-05, the user: "Yes, both labels stand": the main content decides (prose quoting one prompt → prompt set; steps quoting one prompt → recipe); prompt.md should state this rule.* GD-008 (prose quoting one prompt) is labelled prompt set and GD-013 (steps quoting one prompt) recipe. Ignored does not affect either (their prompts are ordinary), but the prompt has no rule for "one quoted prompt"; the eval will show whether one is needed.

### Product terminology (Step 3 corrections)

- "sort / sorting" → **classify / classification**; "not sorted" → **Not classified** (`progress.yaml` terms). "prompt-set" is the stored value; the screen says **prompt set**.
- "image" is the file; the Inbox item is a **screenshot draft** (`source: 'screenshot'`); **Folder watch**, **Sync**, **+ → Folder** as in `src/folder/`; step kinds are **pipe kinds** (`src/recipes/pipeline.ts`). **Make a recipe** (prototype v1) differs from the New recipe dialog's button; both kept.
- New for the glossary (no `GLOSSARY.md` exists): classification, Not classified, Ignored (no text found / looks unsafe), prompt set, `prompt` pipe.

---

## Completeness Scorecard

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Two paths named in code and issue |
| Business Justification | 7/10 | Adequate; frequency self-reported |
| Users & Personas | 8/10 | Single user, frequency stated |
| Requirements Clarity | 9/10 | Every P0 has Given/When/Then; DoD-1..3 traced |
| Scope Definition | 9/10 | Deferred and out of scope explicit |
| Success Criteria | 9/10 | Numbers, method, timeframe |
| Impact Analysis | 9/10 | 10 changes, all intentional, file refs |
| Dependencies | 8/10 | `claude` availability covered by R-006 |
| Risks | 8/10 | Text-only accepted as a risk |
| AI-Driven Profile | 10/10 | Filled; prompt.md drafted |
| Security Callouts | 10/10 | All categories triaged; 7 callouts |
| **Overall** | **96/110** | |
