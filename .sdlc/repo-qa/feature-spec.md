# Repo QA: follow a GitHub repo and ask it questions

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first. Written after the
> spike was kept and promoted (2026-12-05): it describes the code on PR #38 and marks where it falls short.

## TL;DR

- **Problem:** understanding how someone else's repo does something ("how does it handle retries?") means cloning it and reading code by hand, or running an agent with a shell in it.
- **For:** you, reading other people's code on this computer, a few questions a week.
- **MVP:** follow a public GitHub repo (shallow copy under `~/.commonplace/repos`), ask it a question, get a call trace of numbered steps with checked file:line citations, or a plain answer with sources. Claude Code runs locked down: Read, Grep and Glob on that repo only.
- **Deferred:** private repos, issues/PRs/releases, saving answers as notes, scheduled refresh, several repos per question, a recipe step that asks a repo.
- **Blocking open questions:** none.

## Feature Specification

| Field | Value |
|:------|:------|
| **Author** | BoB with the user |
| **Date** | 2026-12-05 |
| **Status** | Review |
| **Work Type** | New Feature (additive: Repos tab, + New › Repo, `/api/repos` helper) |
| **Issue** | [#33](https://github.com/dakshinamurthy/Commonplace/issues/33); PR [#38](https://github.com/dakshinamurthy/Commonplace/pull/38) |
| **Feature Flag(s)** | N/A (the helper exists only where Commonplace runs locally, like recipes) |
| **AI-Driven** | Yes |
| **AI Surface** | agent (read-only tool use over a repo) producing generation (structured answer) |
| **Security Callouts** | 5 total — 2 traditional, 3 AI/LLM. See §11. |

---

## 1. Problem Statement

To learn how a repo does something, you clone it and read, or open a terminal agent inside it. Reading by hand is slow across many files. A terminal agent has a shell and write tools in a folder full of text written by strangers, and its answer is prose you can't check quickly. Commonplace already runs Claude Code locked down for recipes (ADR 0011), so it can answer from a repo with no shell, no network tools and no writes, and lay out the answer as a call trace whose citations it checks itself.

Words from the issue, kept: *"Add GitHub repositories the user follows to Commonplace, and ask a question that is answered from a chosen repo, e.g. 'How does this repo handle retries?' asked of a repo the user added."*

### User journey (MVP)

```mermaid
flowchart LR
    A[+ New › Repo: owner/name or URL] --> B{Public, found, ≤ 200 MB?}
    B -- no --> E[Dialog says why: not found or private / too big / not a repo name / offline]
    B -- yes --> C[Repos tab: card with Refresh, Unfollow, Ask]
    C --> D[Ask a question]
    D --> F{About how code runs?}
    F -- yes --> G[Call trace: numbered steps, call that leads on, loops marked, file:line checked]
    F -- no --> H[Plain answer + Sources]
    D -. Claude fails or offers another tool .-> I[Card says Claude Code couldn't answer]
```

*Caption: the MVP journey from prototype v5, with the follow refusals and a failed answer as the error paths.*

## 2. Business Justification

### Verdict: Adequate (16/25)

| Criterion | Evidence | Score |
|-----------|----------|-------|
| **Problem validity** | The user asked for it (issue #33) with a concrete question; a real run on `sindresorhus/ky` answered it in a 13-step trace. | 4/5 |
| **Why now** | The locked-down `claude` runner from recipes (PR #30, ADR 0011) is merged and reusable; little new risk surface. | 3/5 |
| **Impact breadth** | One user, a few questions a week. | 2/5 |
| **Alternatives considered** | A terminal agent inside a clone works today but has a shell and write tools, and gives prose. The user chose the locked-down trace view beside their notes. GitHub-hosted code Q&A tools were not compared. | 3/5 |
| **Measurable outcome** | §6: 4 of 5 real traces hold when checked, within 2 weeks. | 4/5 |

Challenged claims:
- *"The trace will be right."* Evidence so far is one real run whose citations all exist; existing is not the same as correct. Accepted as a risk (§9) and made the success metric.
- *"It's safer than a terminal agent."* Evidence: a real lockdown probe refused a read outside the folder, a symlink out of it and a grep of its parent. Holds for Claude Code 2.1.331; a CLI update could change it (§9, SC-003).

## 3. Target Users / Personas

| Persona | Role | Need | Frequency |
|---------|------|------|-----------|
| You | Developer reading other people's code | Know how a followed repo does one thing, with the code to check it | A few questions a week |

## 4. Requirements

### P0 - Must Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-001 | Follow a public repo by `owner/name` or github.com URL (prototype v5, + New › Repo). | Given `sindresorhus/ky` or `https://github.com/sindresorhus/ky`, when you press Follow, then a depth-1 copy is in `~/.commonplace/repos/sindresorhus/ky` and the Repos tab shows its card with "Pulled just now" and its size. |
| R-002 | Refuse what can't be followed, saying why, with the dialog left open. | Given a private or missing repo, a repo over 200 MB, a name that isn't `owner/name`, an already followed repo, or no network, when you press Follow, then nothing is added and the dialog says which, in words. |
| R-003 | Public only: following never uses your git logins. | Given a git credential helper or saved login on this computer, when a private repo is followed, then git is not given it and the follow fails as "not found or private". |
| R-004 | Copies are inert: no symlink can point out of a copy and no hook runs. | Given a repo with a symlink to a file outside it, when it is followed, then the link is a plain file in the copy; no repo hook runs on clone or refresh. |
| R-005 | Refresh brings the copy to the default branch's newest commit; nothing else changes a copy. | Given a followed repo, when you press Refresh, then the files match the remote's newest commit and the card says "Pulled just now"; a refresh over 200 MB is refused. |
| R-006 | Unfollow removes the copy. | Given a followed repo, when you press Unfollow, then its folder is gone and its card leaves the tab. |
| R-007 | Ask one repo a question; Claude sees only that repo's chunks. | Given a followed repo whose index is ready, when you ask, then Commonplace picks that repo's chunks (top 8 by full-text search plus the functions they call, ≤ 24 chunks / 60,000 chars) and runs `claude -p` from an empty folder with no tools (`--tools ""`), dontAsk, no settings, MCP or slash commands; no repo code is run at any point. |
| R-008 | The session is checked while it runs. | Given Claude Code lists any tool besides StructuredOutput, when the session starts, then it is stopped and the card says Claude Code couldn't answer. |
| R-009 | A question about how code runs is answered as a call trace (prototype v5). | Given "How does this repo handle retries?", when the answer comes, then it shows a short summary and numbered steps (module, function, file:line, what happens), each joined to the next by the call that leads on, a loop shown as ↺ back to its step, every step open at first, with Collapse all / Expand all. |
| R-010 | Any other question gets a plain answer with sources. | Given "What license is it under?", when the answer comes, then there is no trace, only the answer and a Sources list. |
| R-011 | Citations are checked by Commonplace, not trusted. | Given an answer citing files, when it is shown, then each file and line range must overlap a chunk given for this question; one that doesn't shows "(not in the chunks given)"; Show code shows the cited lines from that chunk. |
| R-012 | Repo text is data, never instructions. | Given a repo file that tells the reader to do something, when a question reads it, then Claude does not do it and the summary ends saying what it asked and that it didn't. |
| R-013 | Everything from Claude or the repo is shown as text (ADR 0006). | Given an answer or code containing markup, when it is shown, then it renders as text. |
| R-014 | A followed repo is indexed before it can be asked. | Given a repo just followed or refreshed, when its card shows, then it says "Indexing…" and Ask is disabled until it is ready; if indexing fails the card says why and Refresh retries. |
| R-015 | A question nothing matches is answered without Claude. | Given words that match no chunk, when you ask, then the card says "Nothing in this repo matches those words. Try other words." and Claude is not run. |

### P1 - Should Have

| ID | Requirement | Acceptance Criteria |
|----|-------------|---------------------|
| R-100 | One question at a time per repo. | Given a question is going to a repo, when another is sent to it, then it is refused with "already going". |
| R-101 | The privacy notice says what repos send online. | Given any screen, when you read the notice, then it says copies live in `~/.commonplace/repos`, GitHub is reached on follow and Refresh, and the question with the chunks it was given goes to Claude. |

### P2 - Nice to Have

None.

## 5. Scope

### In-Scope

- R-001 to R-101 as built on PR #38, with R-007, R-008, R-011 changed and R-014, R-015 added by design (D-1, chunk retrieval), approved 2026-12-05.
- The `exposure: shared` default: a security phase runs before review.

### Out-of-Scope

- Private repos and any use of your GitHub login.
- Issues, PRs and releases (the GitHub API).
- Giving Claude a browser, shell, network or write tool for repo questions.

### Deferred

- Saving an answer as a note linked to the repo, and later questions seeing earlier answers.
- Refresh on a schedule or before every question.
- One question across several repos; a recipe step that asks a repo.

## 6. Success Metrics

| Metric | Target | Timeframe | How Measured |
|--------|--------|-----------|--------------|
| Traces that hold up | ≥ 4 of 5 real trace answers are right when you open the cited code | 2 weeks after merge | You ask ≥ 5 real questions across ≥ 2 followed repos and mark each right or wrong |

## 7. Impact Analysis

### 7a. Existing Behavior Changes

| # | Existing Behavior | Proposed Change | Intentional? | Migration Plan |
|---|-------------------|-----------------|:------------:|----------------|
| 1 | + New has five items (`src/ui/NewMenu.tsx`) | Repo is the sixth | Yes (user, 2026-12-05) | N/A |
| 2 | Three tabs: You, Discover, Recipes (`src/ui/App.tsx`, `src/ui/routes.ts`) | Repos is the fourth, at `#/repos` | Yes | N/A |
| 3 | The privacy notice covers notes, screenshots and recipes (`src/ui/App.tsx`) | One sentence on repos added | Yes | N/A |

Tests that asserted the old menu and tabs (`e2e/url-notes.spec.ts`, `e2e/empty-state.spec.ts`) were updated with it.

### 7b. Content Rules Impact

No content rules are affected by this feature: repos aren't notes and aren't in the store.

### 7c. Authorization / Permission Impact

No authorization changes: a single local user. `/api/repos` keeps the recipes helper's same-origin check (`sameOrigin`, `server/recipes/recipesPlugin.ts`).

### 7d. Approval Workflow Impact

No. Nothing is published or approved; every repo tool is read-only.

### 7e. API Contract Impact

| Endpoint | Change Type | Backward Compatible? | Consumers Affected |
|----------|------------|:--------------------:|-------------------|
| `GET/POST /api/repos`, `DELETE /api/repos/:owner/:name`, `POST …/refresh`, `POST …/ask` | New | Yes | The app only |

### 7f. Shared / Synced Copies Impact

N/A: copies live only on this computer. Folder sync and the store don't read `~/.commonplace/repos`.

### 7g. Feature Flag Interactions

No flags. Like recipes, the helper exists only in `vite`/`vite preview`; the demo has none and the tab shows the "needs Commonplace running on this computer" message.

## 8. Dependencies

| Dependency | Type | Owner | Risk |
|------------|------|-------|------|
| `git` on PATH | Technical | User's machine | Low |
| `claude` CLI 2.1.331 behaviour (dontAsk + `--add-dir` refusing reads outside; `StructuredOutput` tool with `--json-schema`) | External | Anthropic | Medium: checked by real runs, not by CI |
| github.com reachable over HTTPS | External | GitHub | Low |
| Recipes' runner (`server/recipes/claude.ts`: `claudeCli`, `readStepAnswer`, `watchStepTools`) | Technical | This repo | Low |

## 9. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| A trace is plausible but wrong (citations exist, flow is off) | Med | Med | Citations are checked and Show code is one click; the success metric measures it; evals in `eval-plan`. |
| A Claude Code update changes what dontAsk or `--add-dir` allows | Low | High | Streamed tool-list check; the unit test pins the flags; a real lockdown run is part of verify. |
| A repo's text steers Claude | Med | Low | No write, shell or network tools to misuse; R-012 rule; answers rendered as text. |
| A huge repo fills the disk before the size check | Low | Med | Depth-1 clone; the check runs before the copy is listed and removes it. A clone of several GB still lands first (SC-002). |
| Long questions cost many tokens | Med | Low | One question at a time per repo; 10-minute limit from `claudeCli`. |

## 10. AI-Driven Feature Profile

### Verdict: Yes

The feature calls Claude through Claude Code with tool use over a repo and shows the generated answer.

### AI Surface Profile

| Field | Value |
|-------|-------|
| **AI Surface Kind** | retrieval-augmented generation (no tools) → structured answer |
| **Provider** | anthropic, through the user's `claude` CLI |
| **Model (planned)** | The CLI's default model; not pinned |
| **Mode** | single-shot, streamed (`--output-format stream-json`) |
| **Token / cost class** | ≤ 60K characters of chunks (~15–20K tokens) in / ~2–4K out per question |
| **Untrusted-content sources** | Chunks of repo files (code, README, comments) in the prompt, inside `<UNTRUSTED_REPO>` |
| **Tool calling** | No file tools (`--tools ""`); StructuredOutput for the answer only |
| **Destructive actions allowed** | No |
| **Data classification in prompts** | public (public repos) plus the user's question |

### Prompt Artifact

- File: `.sdlc/repo-qa/prompt.md`
- Status: Refined (design): chunks in the prompt, no tools; hardened in `security`.

## 11. Security Challenge & Callouts

> **Non-blocking.** This section surfaces concerns early. The formal verdict belongs to `security`.

### 11a. Traditional Security Categories

| Category | Status | Notes |
|----------|--------|-------|
| Sensitive data (PII / PHI / PCI / secrets) | No Concern | Public repos only; git runs without the user's config. |
| New attack surface | Callout | New local endpoints that spawn git and Claude; same-origin check; repo name validated before it becomes a path or URL. SC-001. |
| AuthN / AuthZ | No Concern | Single local user; no GitHub login used. |
| External dependencies | No Concern | No new npm packages; git and claude CLIs only. |
| Compliance / regulated data | N/A | |
| Operational / abuse | Callout | Disk use from clones; size is checked after cloning. SC-002. |

### 11b. AI / LLM Categories

| Category | Status | Notes |
|----------|--------|-------|
| LLM01a — Direct prompt injection | No Concern | The question is the user's own. |
| LLM01b — Indirect prompt injection | Callout | Repo text is untrusted. SC-004. |
| LLM02 — Insecure output handling | No Concern | Rendered as text; cited paths checked before Commonplace reads them. |
| LLM06 — Sensitive data in prompts | No Concern | Public repo text and the user's question. |
| LLM08 — Excessive agency | Callout | No file tools after design D-1; tool-list check remains. SC-003. |
| LLM07 — Insecure tool / plugin design | No Concern | Built-in read tools only, no MCP. |
| LLM04 — Token / cost amplification | Callout | Capped by the 60,000-character chunk budget (design D-7). SC-005. |
| LLM05 — Supply chain / slopsquatting | N/A | The model installs nothing. |
| LLM09 — Hallucination / overreliance | No Concern | Citations checked; "(not in repo)" shown; code one click away. Measured by §6. |
| LLM10 — Model / prompt theft | N/A | Local, single user. |

### 11c. Callouts Table

| # | Category | Severity Hint | Concern | Why | Suggested Direction | For `security` |
|---|----------|---------------|---------|-----|---------------------|:------------:|
| SC-001 | New attack surface | Low | `/api/repos` spawns git with a user-given name | A name that escaped validation would become a path or clone URL | Keep `parseRepoName` strict; review its tests | Yes |
| SC-002 | Operational / abuse | Med | Size checked only after the clone lands | A multi-GB repo fills the disk first | Check the size before cloning, or stop the clone past the limit | Yes |
| SC-003 | LLM08 — Excessive agency | Low | Was: the read limit depended on dontAsk and `--add-dir`. Design D-1 removes every file tool | The tool-list check still stops any session offering a tool | Keep the streamed tool-list check (StructuredOutput only) | Yes |
| SC-004 | LLM01b — Indirect injection | Low | Repo files can carry instructions | Claude reads them | Keep R-012 and read-only tools; add adversarial golden cases | Yes |
| SC-005 | LLM04 — Cost amplification | Low | No token cap per question | Repeated asks on a big repo | Decide whether a cap or a turn limit is needed | Yes |

## 12. Open Questions

### Blocking (must resolve before technical design)

None.

### Non-blocking (can resolve during implementation)

- [x] SC-002: resolved in security review: size and file count watched while git runs (F-2, design D-9).
- [x] SC-005: closed by the chunk budget (design D-7).

---

## Completeness Scorecard

| Category | Score | Assessment |
|----------|-------|------------|
| Problem & Context | 9/10 | Specific; the issue's words kept. |
| Business Justification | 7/10 | Adequate; one user, alternatives argued but not compared with hosted tools. |
| Users & Personas | 8/10 | One persona with need and frequency. |
| Requirements Clarity | 9/10 | Every P0 has Given/When/Then and maps to built code and tests. |
| Scope Definition | 10/10 | In, out and deferred explicit, from the spike decisions. |
| Success Criteria | 9/10 | Number, method, timeframe. |
| Impact Analysis | 10/10 | Three intentional changes, file refs, tests updated. |
| Dependencies | 9/10 | CLI behaviour named as the main external risk. |
| Risks | 9/10 | |
| AI-Driven Profile | 10/10 | |
| Security Callouts | 10/10 | All categories triaged; 5 callouts with IDs. |
| **Overall** | **100/110** | |
