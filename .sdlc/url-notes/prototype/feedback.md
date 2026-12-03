# URL notes: prototype feedback

Questions (agreed 2026-12-02):
- Q1: How do you add a URL note? (paste a link beside screenshot upload, same draft review)
- Q2: What fills the draft? Variant A, fully local (title guessed from the address) vs B, fetch title and summary on request
- Q3: How does a URL note differ from a screenshot note? (link card in place of the screenshot, Open button)

Look: Personal UI redesign. Each item is marked change / requirement / out of scope.

## v1 (2026-12-02)

- "Inbox should be able to accept either an uploaded file or a URL" → **change**: one combined input that takes a pasted link, a dropped or chosen screenshot, or a pasted image, and tells which it got. (v1 had two separate controls and the screenshot path was not clickable.) Applied in v2.
- Q2 (A or B): no answer yet; both variants stay in v2.

## v2 (2026-12-02)

- "Or you can add a +New button at the top that takes a URL or File as input and a pop-up appears which takes the input and has a upload or cancel button." → **change**: a + New button in the header opens a dialog taking a link or a file, with Upload and Cancel. Applied in v3; v2's in-Inbox box kept for comparison.

## v3 (2026-12-02)

- "V2 is confusing. Let's go with V3." → **change**: v3's + New pop-up is the base; v2's in-Inbox box is dropped.
- "+New should be a dropdown with Upload or URL as the menu. It will keep our flows isolated and easy to test." → **change**: + New opens a menu with Upload and URL; each opens its own pop-up. Applied in v4.

## v4 (2026-12-02)

- "B, fetch on request" → **change** (answers Q2): only variant B stays; every URL draft offers Fetch title and summary with the privacy note. Applied in v5.
- **requirement** (from Q2 B): fetching sends one request to the link's own site, only when the user presses Fetch; nothing else leaves the browser. Spec must say how this squares with "nothing leaves your machine" and the CSP's `connect-src 'self'`.

## v5 (2026-12-02)

- "Sign off v5" → **signed off**. Recorded in `../progress.yaml` with the file's hash; `bob-spec` builds from v5.

## Changes agreed at spec (2026-12-02)

- "I think the privacy concern we have added is misleading. Customer data wouldn't leave, but a fetch could always happen." → **change**: the warning box goes; the promise becomes "Your notes, screenshots and tags stay in this browser. Commonplace only goes online to fetch the title of a link you add."
- "Fetch automatically" → **change** to signed-off v5: Add fetches title and summary at once; no Fetch button. The rest of v5 stands as signed off.
- "In the UI, each link needs to be shown as card with the appropriate boundaries in which the Edit and Delete appear. Can we change Edit and Delete to use icons instead of text." → **change**: every link (on a URL note, a screenshot note and a screenshot draft) is its own bordered card with edit and delete icons inside; the note's Edit and Delete become icons too. Applied in v6 with the two changes above.

## v6 (2026-12-02)

- "Sign off v6" → **signed off**, replacing v5. Recorded in `../progress.yaml` with the file's hash.

## Build-time feedback (2026-12-03, during T-005)

- "For the design inbox should be a grid of cards. Each card is one note. Clicking on the card will open a screen split with the details of the note." → **change**: the Inbox shows its drafts as a grid of cards; clicking one splits the screen, cards in a narrow column on the left and that draft's review on the right; Close or Escape returns to the full grid. Applied in v7. Build paused at T-005 until v7 is signed off.
- "Approved" → v7 **signed off**, replacing v6. Scope: the Inbox only; the Notes tab keeps its list (the user was asked and did not extend it).
