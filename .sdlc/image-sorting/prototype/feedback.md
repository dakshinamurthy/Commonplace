# Prototype feedback: image classification (#31)

Each piece of feedback is recorded as the user said it, then marked **change**, **requirement** or **out of scope**.

## Questions (agreed 2026-12-05, the user: "Yes.")

1. Where does the classification show on a draft: a status line under Text (A) or a chip by the screenshot (B)?
2. Is **Keep as prompts**, with each prompt as its own copyable block, clear next to **Make a recipe**?
3. Are **Not classified** with **Retry**, and the queued "Waiting to classify…" state of a Folder watch batch, clear at a glance?

## Flows

Upload content, Upload recipe → Make a recipe, Upload prompt set → Keep as prompts or Make a recipe, classification fails → Retry, Folder watch drops 4 images (classified one at a time).

## v1

- F1, the user: "A · Status line". **Answers Q1:** the result shows as a status line under Text. **change:** v2 drops variant B.
- Sign-off, the user: "v1 is fine". v1 signed off with variant A.
- Spec round 1 (2026-12-05) chose **OCR text only**. v1's Upload notice ("The image is sent to Anthropic…") is therefore wrong for the real feature. It was shown for reference only, and spec does not carry it forward.
- Questions 2 and 3, and the two side questions (change the type by hand, show the type on content drafts): not answered yet.
