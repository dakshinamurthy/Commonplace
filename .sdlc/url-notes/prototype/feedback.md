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
