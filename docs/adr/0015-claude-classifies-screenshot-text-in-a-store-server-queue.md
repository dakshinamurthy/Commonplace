# 0015. Claude classifies screenshot text in a store-server queue

- Status: accepted (amended 2026-12-05, security review D-31, D-32, D-33, D-35)
- Date: 2026-12-05
- Feature: image-sorting ([technical-design.md](../../.sdlc/image-sorting/technical-design.md), Decision Log D-1, D-2, D-3, D-9, D-10, D-16, D-18)

Numbered 0014 because 0012 and 0013 belong to a parallel branch (#33).

## Context
A recipe or prompt-set screenshot that arrives by Upload or Folder watch becomes a plain draft, so the user has to notice and redo it through Recipes. Screenshots may hold personal data and stay on this computer (ADR 0004); their OCR text already goes to the user's `claude` command for a title and tags. That text is untrusted: it can try to steer Claude or describe harmful steps that Make a recipe would turn into a pipeline.

## Decision
- After OCR, each screenshot draft from Upload or Folder watch is classified by one `claude -p` run that returns `{ type, prompts, title, tags }`. Type is `content`, `recipe`, `prompt-set`, `unclear` or `ignored`. This run replaces the separate title-and-tags run (`suggest.ts`).
- Only the OCR text is sent, never the image: at most 4000 characters, on stdin inside a per-run `<UNTRUSTED_TEXT_nonce>` wrapper that the text can't close (T-015), with no tools, MCP, slash commands or session, and a 30 s timeout. The answer must match `CLASSIFY_SCHEMA`; prompts that don't appear in the text are dropped.
- The runs go through an in-memory queue in the store server, one at a time, at most 20 pending. `POST /api/store/drafts/:id/classify` queues a draft and answers 202; the client re-reads the draft every 2 s while it is waiting or classifying.
- `classification` (waiting, classifying, content, recipe, prompt-set, not-classified) and `prompts` are columns on `draft` and `note`. Only the queue writes them; `PATCH /drafts/:id` drops those fields.
- An `ignored` answer deletes the new draft and its image. It never deletes a note or the source file. `ignored` is not stored: the last 200 ignored ids are kept in memory so the client can say "Ignored: looks unsafe".
- No answer, a timeout, the wrong shape or `unclear` makes the draft Not classified, with Retry. On start, the store server turns every waiting or classifying draft into Not classified; a page reload interrupts nothing.

## Amendment (2026-12-05, security review)
The image-sorting security review ([security-review.md](../../.sdlc/image-sorting/security-review.md) F-3..F-5, F-7..F-10; [technical-design.md](../../.sdlc/image-sorting/technical-design.md) Decision Log D-31, D-32, D-33, D-35), approved by the user 2026-12-05, tightens this decision:
- Only the server writes the classification (D-31): every route that writes a draft or note (`POST /drafts`, `/drafts/import`, `PATCH`, `/keep`) picks named fields and ignores `classification` and `prompts`; Keep copies them from the draft's own columns. `/classify` takes no text and classifies the stored text, so Retry saves the edited Text first. A result lands only if the draft id, the job's token and `classifying` all match.
- The classifier spawn is locked down like every recipe spawn (D-32): `--setting-sources ""`, `--safe-mode` and `--permission-mode dontAsk` as well, from a fresh empty temp folder. A timeout ends in SIGKILL, backed by the queue's own timer; an early exit cannot crash the store; stopping the server kills the running child. Logs hold a reason code and the draft id, never the text or stderr.
- Every `ignored` answer writes an audit line (D-33): draft id, source and time, no text or file name, so a false Ignored leaves a trace beyond the Ignored listing. The store server prints it to its console as `Ignored as unsafe: draft <id> source <source> at <time>` (`classify.ts`).
- Back-pressure (D-35): the client sends a draft to the queue only while it has room and offers a full one again; three failures in a row pause the queue for 60 s and mark the waiting drafts Not classified. Polling reads the classification column for a list of ids, not the drafts.

This narrows what the classifier and the routes can do, so it amends rather than supersedes this ADR.

## Notes from the build (2026-12-06)
- The queue's limit of 20 counts drafts waiting, not the one being classified.
- A Claude answer over 1 MB is Not classified with its own reason code, `too-long`.
- A no-prompts answer writes no title or tags (TC-013).
- The Vite dev proxy keeps the browser's Host (`changeOrigin: false`); rewriting it made every store write fail the same-origin check.
- Sync asks for classification before refreshing the drafts, so drafts waiting in the queue are listed.
- Prompt 1 treats a recipe as steps on a computer or phone; a food recipe is content (T-016; its real eval re-run awaits the user's approval).

## Rejected
- Sending the image to Claude: the user's choice, to keep images on this computer. ADR 0004 stands.
- Two runs per screenshot (type, then title and tags): twice the runs and waits.
- A client-side queue like `ocrQueue.ts`: lost on reload, and one per tab.
- Server-sent events or held requests: no second use, and they hold connections the browser limits per host.
- Re-queuing interrupted drafts on restart: hides the failure; Retry is one click.
- Storing `ignored`, or trusting the client to write the classification: a tab could fake a type past the guard.

## Consequences
- Classification is advisory, except `ignored`, which drops an image unseen; the traces are the Ignored listing and the audit line (D-33), and a false Ignored can't be undone (feature-spec OQ-9).
- `ignored` is a model's judgement, not a boundary: ADR 0011 still gates every recipe made from a draft's text.
- Without `claude`, every screenshot draft is Not classified and works as a plain draft. The ignored list is lost on restart.
- Code: `server/store/classifyAnswer.ts` (args, schema, checks), `server/store/classifyQueue.ts`, `server/store/classify.ts` (start, apply, restart sweep), the routes in `server/store/routes.ts`, and `src/capture/classifyScreenshot.ts`.
