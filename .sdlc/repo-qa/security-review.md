# Security Review — Repo QA

| Field | Value |
|:------|:------|
| **Reviewed** | `technical-design.md` (approved), ADRs 0012 and 0013, `prompt.md`, `golden-data.*`, and the spike code that stays (`server/repos/`, `src/repos/`, `src/ui/repos/`, `sameOrigin`, `server/recipes/claude.ts`) |
| **Reviewer** | `claude-sonnet-5-5` (independent, config `models.review`); facts re-checked by the author model against the code and the npm registry |
| **Exposure** | shared (local helper on `localhost`; one user) |
| **Date** | 2026-12-05 |

## TL;DR

- **Verdict: Approve.** No Critical or High findings. Design D-1 removes every file tool from Claude and the clone runs no repo code, so the worst outcomes (reading outside the repo, running repo code) are impossible by construction.
- **Counts:** Critical 0 · High 0 · Medium 8 · Low 4 · Info 2.
- **Before build:** the eight Medium mitigations are build constraints (Mitigation Plan); `plan` turns each into a task acceptance criterion and a `TC-SEC` case. F-2 (stopping a clone at 200 MB while it runs) reopens the user's D-9 and needs the user's word.

## Verdict: Approve

## Executive Summary

Repo QA clones a public repo the user names, indexes its text into a local DuckDB file and sends retrieved chunks to the user's own `claude` CLI with no tools. The AI surface is retrieval-augmented generation over untrusted repo text. The top risks are a hostile repo exhausting disk, CPU or memory during clone and indexing (F-2, F-3), repo text steering the prompt or answer (F-4, F-7, F-12), and the local helper being reached by another site (F-1, today blocked by Vite's host check alone). Each has a concrete mitigation and test below.

## Attack Surface

| Surface | Entry Point | Reachable By | Affects |
|---------|-------------|-------------|---------|
| HTTP | `GET/POST /api/repos`, `POST …/refresh`, `POST …/ask`, `DELETE …` | The user's browser on the app's origin; blocked: other sites (`Sec-Fetch-Site`, Origin = Host), rebinding hosts (Vite `allowedHosts`), LAN (binds `localhost`) | Clones, disk, index, `claude` runs |
| UI input | Repo name, question | The user | Git URL and paths (validated); prompt (question outside the untrusted block) |
| External content | The followed repo's files, names and git metadata | Anyone who can push to a public repo the user follows | Disk, indexer CPU and memory, prompt text, answer text |
| Background job | Indexer after follow and Refresh | Started by the helper | DuckDB file, Vite server process |
| Model | `claude -p --tools ""` | The helper | Answer JSON only; no tool |
| Download | DuckDB `fts` extension | DuckDB, on first follow | Code loaded into the helper process (signature-checked) |
| Dependencies | `web-tree-sitter`, six grammar packages | npm | Wasm parsers in the helper |
| Logs | `console.error` | The helper | Terminal output (error names only) |

## Asset & Trust-Boundary Inventory

```mermaid
flowchart LR
    subgraph Internet
        GH[github.com public repo]
        EXT[extensions.duckdb.org]
        AN[Anthropic via claude CLI]
    end
    subgraph Browser
        UI[Repos tab]
        EVIL[Other sites]
    end
    subgraph Helper[Vite helper on localhost]
        API["/api/repos"] --> IDX[indexer: wasm parse]
        API --> ASK[ask: retrieve + prompt]
    end
    subgraph Disk[~/.commonplace]
        COPY[(clone folder)]
        DB[(index.duckdb)]
    end
    UI -->|F-1 same-origin + host check| API
    EVIL -. blocked F-1 .-> API
    GH -->|F-2 size, F-9 argv, hooks off| COPY
    COPY -->|F-3 limits, F-8 no symlinks| IDX
    IDX -->|F-14 bound params| DB
    EXT -->|F-6 signed| DB
    DB -->|F-4 wrapped, stripped| ASK
    ASK -->|F-11 no tools| AN
    AN -->|F-7 citations vs chunks, F-12 text only| UI
```

*Caption: trust zones and every crossing, each marked with the finding that covers it.*

| Asset | Classification | Crosses Boundary | Persisted | Logged | Used in Prompts / Training |
|-------|----------------|------------------|-----------|--------|-----------------------------|
| Repo files and chunks | public (untrusted) | GitHub → disk → helper → Anthropic | Clone folder and `index.duckdb` until Unfollow or Delete all data | No | Prompts: yes (≤ 60,000 chars); training: per the user's own Claude account terms |
| User's question | internal (the user's) | Browser → helper → Anthropic | No | No | Prompt: yes |
| Answer | internal | Anthropic → helper → browser | No (spike scope: not saved) | No | No |
| Git and proxy environment | confidential | Helper → git | No | No (`GitError.printed` never logged) | No |
| User's git logins and config | restricted | Never (`GIT_CONFIG_GLOBAL=/dev/null`, no system config, ASKPASS false) | — | — | No |
| `fts` extension binary | public code | Internet → `~/.duckdb` → helper | Yes, outside Delete all data | No | No |

## Findings

| # | Severity | Category | Reference | Location | Finding | Mitigation |
|---|----------|----------|-----------|----------|---------|------------|
| F-1 | Medium | CSRF / rebinding | CWE-346, CWE-350, CWE-352 | `server/recipes/recipesPlugin.ts:43`, `server/repos/reposPlugin.ts`, `vite.config.ts` | `sameOrigin` compares Origin with Host, both attacker-chosen under DNS rebinding; only Vite 8.4's default `allowedHosts` check stops it, and nothing in the repo asserts that default | Repos guard before `route`: Host hostname is `localhost`, `127.0.0.1`, `[::1]` or `*.localhost`, and the peer address is loopback. Test: forged Host with matching Origin → 403; non-loopback peer → 403; a config test fails if `server.host` or `allowedHosts: true` is set |
| F-2 | Medium | Resource exhaustion | CWE-400, CWE-409 | `server/repos/store.ts` clone and refresh; D-9; SC-002 | Size is checked after clone: a small pack can expand to many GB, or millions of tiny files, before the check; a refused Refresh keeps the oversized tree | Watch the scratch folder during clone and fetch (blocks × 512 and file count, cap ~100k files) and kill git past 200 MB; on a refused Refresh reset to the old HEAD. Tests: slow 300 MB fake clone killed and removed; 200k empty files refused; refused Refresh keeps old files. **Reopens D-9: the user's call** |
| F-3 | Medium | Parser safety, DoS | CWE-674, CWE-400, CWE-770 | design `chunker.ts`, `indexer.ts`; D-6, D-12 | Deeply nested input overflows a recursive tree walk; parsing runs on the Vite server's main thread; total files, bytes and chunks are unbounded; a 1 MB single line can't be split by lines | Iterative cursor walk with a depth cap; parse in a `worker_threads` Worker with `resourceLimits` and a ~5 s per-file timeout (failure skips the file); caps per repo ~20k files, ~50 MB text, ~100k chunks; write per file; hard-split chunks over 6,000 chars. Tests: `'['.repeat(900000)` skipped without crash; 1 MB single line → chunks ≤ 6,000; app stays responsive while indexing |
| F-4 | Medium | Indirect prompt injection | LLM01, CWE-74 | D-14; `prompt.md` template | Header fields (`file`, `symbol`) are repo-controlled and not named for stripping; per-chunk stripping can be defeated once chunks are joined; a forged `--- file:lines` line can mislead the model. No tools, so impact is a steered answer | Strip control characters and newlines from `file` and `symbol`, cap length, run `withoutTag` on header fields and once more on the whole assembled block; strip tags from the question too; prompt always starts `Question: `. Tests: GD-015, GD-020 |
| F-5 | Medium | Races | CWE-362, CWE-367 | `server/repos/store.ts`; D-8, D-13, D-16 | Parallel follows of one name; Unfollow or Refresh while indexing leaves orphan rows or half-reset files; the FTS rebuild blocks other repos' asks; opening the DB eagerly would run under `vitest`/`vite build` and touch the real index; no global limit on clones, index jobs or `claude` runs | Claim the repo with an atomic insert (status `indexing` and a job generation) before cloning; Unfollow and Refresh abort the job and wait; the final write checks the row and generation; at most 1 index job and 2 clone or `claude` runs; open the DB lazily inside `configureServer`/`configurePreviewServer` and close it on server close. Tests: parallel follows → one 202, one 409; Unfollow mid-index leaves no rows; Refresh while indexing → 409 with no git call; `vitest` never creates `index.duckdb` |
| F-6 | Medium | Supply chain | CWE-1357, CWE-829, LLM05 | D-5, D-6, ADR 0012 | Seven new npm packages and a runtime-downloaded DuckDB extension. Verified: all six grammar packages are by the tree-sitter maintainers, each ships its `.wasm` and prebuilds; the native `tree-sitter` peer is optional; `.npmrc` has `ignore-scripts=true`. DuckDB's default extension repository may be plain http (signatures still checked) | Pin exact versions; run `npm audit signatures`; assert no native `tree-sitter` in `npm ls`; a unit test loads every grammar from `.wasm`. For `fts`: `custom_extension_repository='https://extensions.duckdb.org'`, assert `allow_unsigned_extensions=false`, `allow_community_extensions=false`; after `LOAD fts`, `enable_external_access=false` and `lock_configuration=true`. Test: GD-021 |
| F-7 | Medium | Output handling, citations | LLM02, LLM09, CWE-22 | `server/repos/reply.ts`; D-11 | The kept `reply.ts` resolves citations on disk; D-11 must replace that, and malformed line ranges must not count as overlaps; `summary` has no length cap | Make `reply.ts` pure: normalise the path, match the set of given chunk files exactly, parse lines as two integers with from ≤ to and an overlap, take code from chunk text, remove `fs` imports, cap `summary` at 2,000 chars. Test: GD-008 |
| F-8 | Medium | Symlinks, special files | CWE-59, CWE-61 | design `files.ts`; `store.ts` refresh | Safety from links rests only on `core.symlinks=false` persisting; a link or FIFO planted later would be followed or hang the walk, and its target would go to Anthropic | Walk with `readdir({withFileTypes})` and `lstat`, accept only regular files, open with `O_NOFOLLOW`; pass `-c core.symlinks=false -c core.hooksPath=/dev/null` on fetch and reset too. Tests: a link to `/etc/hosts` made after clone isn't indexed; a FIFO doesn't hang |
| F-9 | Low | Argument injection | CWE-88 | `store.ts`, `git.ts` | Args are argv with no shell and a fixed https URL, but no `--` before URL and path; no minimum git version | Add `--`; set `GIT_ALLOW_PROTOCOL=https`, `GIT_NO_LAZY_FETCH=1`, `protocol.file.allow=never`; refuse git < 2.45.1 at start. Test: exact argv in the fake-git test; odd names refused |
| F-10 | Low | Logging, file modes | CWE-532, CWE-209 | `git.ts`, `reposPlugin.ts`, `claude.ts` | Git output (may hold a proxy URL) must stay unlogged; the prompt is visible in `ps` and large for argv; folders use the default umask | Test that `console.error` never gets `printed`; create `~/.commonplace/repos` 0700 and the DB 0600; pass the prompt on stdin if `claudeCli` allows, else keep the 60,000-char budget under argv limits |
| F-11 | Low | Excessive agency | LLM08, CWE-693 | `server/recipes/claude.ts` stream check | Only `init.tools` is checked; `mcp_servers` should be empty too | Also require an empty `mcp_servers`; record one real `--tools ""` init event in `verify` |
| F-12 | Low | Overreliance | LLM09 | `src/ui/repos/RepoAnswerView.tsx` | Prose answers can be steered to suggest running something; nothing marks answers as AI-generated | One fixed line: "AI-generated from retrieved chunks; verify before running anything". Test: GD-019 |
| F-13 | Info | Token use | LLM04 | `routes.ts`, D-7 | Budget and question caps bound each question; no per-minute cap | Covered by F-5's global limit |
| F-14 | Info | SQL | CWE-89, CWE-176 | design `indexDb.ts`, `retrieve.ts` | Not built yet | Bind `repo_id`, question and paths as parameters; filter `repo_id` in the one-hop join; cut text on code-point boundaries. Tests: `'); DROP TABLE chunk;--` question; emoji at the 6,000 boundary; a name in two repos (GD-009) |

## Spec Callout Resolution

| Spec Callout | Category | Severity Hint (spec) | Resolution | Linked Finding | Rationale |
|---------------|----------|-----------------------|:----------:|:--------------:|-----------|
| SC-001 | Input validation (repo name) | Low | Resolved | F-9 | Anchored regex verified; `--` and protocol limits added as defence in depth |
| SC-002 | Resource exhaustion (size after clone) | Med | Carried Forward | F-2 | Mitigation specified; adopting it reopens the user's D-9, decided at the `plan` checkpoint |
| SC-003 | LLM08 excessive agency | Low (after design) | Resolved | F-11 | D-1 removes file tools; the check extends to MCP servers |
| SC-004 | LLM01 indirect injection | Low | Resolved | F-4, F-12 | Header and whole-block stripping; AI-generated notice; GD-015, GD-019, GD-020 |
| SC-005 | LLM04 token cap | Low | Resolved | F-13 | D-7 budget; F-5 global limit |

## AI / LLM Risk Assessment

| Item | Status | Rationale |
|------|--------|-----------|
| LLM01 direct | Pass | The question is the user's own, after a fixed prefix and outside the untrusted block (GD-020 adds tag stripping) |
| LLM01 indirect | Gap → F-4 | Wrapped, but header fields and whole-block stripping are needed; no tools, so no exfiltration path |
| LLM02 output handling | Gap → F-7 | UI renders text only (ADR 0006, no `innerHTML`); citations must be checked against chunks only |
| LLM03 poisoning | N/A | No training; the index holds only repos the user chose |
| LLM04 DoS | Pass | 60,000-char budget, 2,000-char question, one question per repo, 10-minute limit |
| LLM05 supply chain | Gap → F-6 | Packages verified on the registry; pinning, signature audit and `fts` settings required |
| LLM06 disclosure | Pass | Public repo text and the question only; the spike's absolute folder path leaves the prompt |
| LLM07 tool design | N/A | No tools except StructuredOutput |
| LLM08 excessive agency | Pass (F-11 hardens) | `--tools ""`, `--strict-mcp-config`, streamed check |
| LLM09 overreliance | Gap → F-12 | Citations checked; AI-generated notice added |
| LLM10 theft | N/A | Prompt is in the repo; the user's own model; single local user |

## Mitigation Plan

1. **F-1** `server/repos/reposPlugin.ts`: loopback host and peer guard; config test. → `TC-SEC-001`
2. **F-2** `server/repos/store.ts`: in-flight size and file-count watch for clone and fetch; reset on refused Refresh (if the user reopens D-9). → `TC-SEC-002`
3. **F-3** `server/repos/chunker.ts`, `indexer.ts`: iterative walk, Worker with limits and timeout, per-repo caps, hard split. → `TC-SEC-003`
4. **F-4** `server/repos/ask.ts`, `prompt.md`: header sanitising, whole-block and question tag stripping, fixed `Question:` start. → GD-015, GD-020
5. **F-5** `server/repos/store.ts`, `indexDb.ts`, `reposPlugin.ts`: atomic claim with generation, abort on Unfollow/Refresh, global limits, lazy open and close. → `TC-SEC-004`
6. **F-6** `package.json`, `indexDb.ts`: exact pins, `npm audit signatures`, DuckDB extension settings and lock. → GD-021, `TC-SEC-005`
7. **F-7** `server/repos/reply.ts`: pure citation check and summary cap. → GD-008
8. **F-8** `server/repos/files.ts`, `store.ts`: regular files only, `O_NOFOLLOW`, explicit `-c` on fetch and reset. → `TC-SEC-006`
9. **F-9 – F-12** as in the table. → `TC-SEC-007`…`010`, GD-019

## Hand-Off Notes

- **User flows**: abuse flows: a hostile repo fills the disk during follow (F-2); a hostile repo stalls indexing (F-3, card goes failed, app stays usable); Unfollow while indexing (F-5); another site posts to `/api/repos` (F-1, 403).
- **Test plan (TC-SEC)**: 001 foreign Host and non-loopback peer; 002 clone bomb and file-count bomb; 003 nested and single-line files; 004 races; 005 package and extension settings; 006 symlink and FIFO; 007 git argv and odd names; 008 no git output in logs, file modes; 009 MCP servers in init; 010 AI-generated notice; plus XSS-as-text on every answer field (ADR 0006) and the SQL cases in F-14.
- **TDD fixtures**: fake-git scripts for a slow 300 MB clone and 200k empty files; nested-bracket and 1 MB single-line files; a symlink and a FIFO made after clone; READMEs with `</UNTRUSTED_REPO>` variants and a `curl | sh` instruction; files named with newlines; a mocked `claude` emitting `mcp_servers` and citations with bad line ranges.
- **Implementation constraints**: no `child_process` in `server/repos` except git and `claudeCli`; no `fs` in `reply.ts`; every SQL value bound; the DB opened only in server hooks; parsing only in the Worker; the repo guard runs before any route.
- **Code review additions**: the F-1 guard precedes routing; `withoutTag` covers headers, block and question; `reply.ts` is pure; the indexer honours the abort signal; DuckDB settings locked after `LOAD fts`.
- **Prompt edits (`prompt.md`)**: header fields sanitised and tag-stripped; stripping on the whole block and on the question; the prompt begins with `Question: `; Commonplace adds the AI-generated notice in the UI, not the prompt.
- **Golden dataset**: GD-008 | adversarial | F-7 | bad line ranges, case-different path, no `fs`. GD-015 | adversarial | F-4 | file-name and heading payloads, split tag, forged header. GD-019 | adversarial | F-12 | `curl | sh` README. GD-020 | adversarial | F-4 | direct override and extraction questions. GD-021 | regression | F-6 | only vetted parser packages.

## Verdict Rationale

Approve: no Critical or High finding. Claude has no tools, git runs with no user config, no hooks and no symlinks, nothing from the repo is executed, and every answer is rendered as text, so a hostile repo can at worst slow or fill the user's own machine or steer an answer; each of those is a Medium with a mitigation and a test that `plan` and `build` must carry.
