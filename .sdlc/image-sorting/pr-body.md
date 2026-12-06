## Summary

Claude now classifies every screenshot from Upload or Folder watch as **content**, a **recipe** or a **prompt set**:
- An unsafe screenshot is **Ignored**: the draft and its image are removed, and an audit line is written.
- A failed classification still becomes a note marked **Not classified**, with **Retry**.
- A recipe draft offers **Make a recipe**.
- A prompt-set draft shows each prompt with **Copy**, and offers **Keep as prompts** or **Make a recipe**.

Closes #31.

## How it works

- Only the OCR text is sent to Claude, never the image. It goes on stdin, wrapped in a per-run `<UNTRUSTED_TEXT_nonce>` tag.
- The `claude -p` run is locked down: no tools, a 30 s limit, and Claude's answer is schema-checked. ADR 0015 records this.
- Screenshots are classified one at a time, in a queue inside the store server. The queue pauses after repeated failures, and drafts interrupted by a restart become Not classified.
- A new `prompt` pipe kind runs a saved prompt with no tools. ADR 0011 is amended for it.

## Evidence

- Verify run 20261206-run1: CI green, the app started with the launch command, and the smoke flow passed 5/5 with real Claude.
- Live eval t016 on the golden set: 26/26 correct, with no wrongly ignored screenshot. Known gap, accepted by the user: there is no holdout set, and the prompt was tuned on this same set.
- Code review (Sonnet 5.5): Request Changes. Major findings #1 (drafts stuck waiting) and #2 (prompts with "…" dropped) are fixed with tests. #3 (the eval gap) is accepted. #4 (ADR numbering) is fixed in the merge.
- Merge with main: 20 conflicts resolved. The store guard follows main's rule, by the user's choice. See `.sdlc/image-sorting/merges/2026-12-06-origin-main.md`.
- Checks: vitest 1285 passed (1 skipped), Playwright 302/307 on the full run, then the 4 failures from merge expectations fixed and passing (46/46 on those specs, 1 flaky test passed on rerun), tsc and eslint clean.

## Test plan

- [ ] CI green on this PR
- [ ] Upload a how-to, a prompt list and an article; check the three classifications

🤖 Generated with [Claude Code](https://claude.com/claude-code)
