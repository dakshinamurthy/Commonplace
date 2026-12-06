# Repo QA prototype feedback

Questions this prototype answers (agreed 2026-12-05):
1. Where do followed repos live? The user chose a new **Repos** tab.
2. How does an answer show the files it cites? Variant A (inline path:line chips that open a read-only snippet) or variant B (a Sources list under the answer).

Flows: + New › Repo (follow by owner/name or URL, with the errors for private, over 200 MB, and bad input); repo card with Refresh and Unfollow; ask one repo a question and read the cited answer.

## v1

- F1 (2026-12-05), verbatim: "Can we instead show the response as a call tracker. How the control flows from one module to the other?"
  **change**: v2 replaces both citation variants with a call trace: numbered hops (module, function, file:line chip that opens the lines, what happens there) joined by the call that leads to the next hop, loops shown as a return arrow.
  Not asked, added in v2 for the user to judge: a question that isn't about how something runs (e.g. the license) gets a plain answer with a Sources list, since it has no control flow to trace.

## v2

- F2 (2026-12-05), verbatim: "If the trace loop is very long, how do we handle that without making the user scroll for a very long time"
  **change**: v3 keeps a long trace short. A one-line route of modules at the top (click to jump); consecutive steps in one module fold into a group ("middleware · steps 4–7 · runMiddleware() → … → logRequest()"), groups over 2 steps start folded; a loop stays one group with a ↺ mark instead of being unrolled; each step is one line, its explanation and code open on click; Expand all / Collapse all. A 14-step sample question shows it.

## v3

- F3 (2026-12-05), verbatim: "V2 had better stack trace. V3 looks confusing. Can we try v2 with collapsable lists"
  **change**: v4 drops v3's route line and module groups and goes back to v2's numbered steps joined by the call that leads on. Each step folds to one line (module, function, file:line); open it for what happens there and a Show code button. A trace of up to 6 steps opens in full, a longer one starts folded; Expand all / Collapse all.
  A fourth round: the user asked for it, which the orchestrator takes as their choice to keep iterating (spike.md §2).

## v4

- F4 (2026-12-05), verbatim: "V4 is good. Instead of Collapse All as default, start with Expand All"
  **change**: v5 opens every step by default, for any trace length; Collapse all folds them to one line each.

## v5

- Signed off (2026-12-05), verbatim: "Sign off v5"
