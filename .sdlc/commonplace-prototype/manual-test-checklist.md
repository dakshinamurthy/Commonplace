# Manual Test Checklist — Commonplace prototype

> These test cases require human verification and cannot be fully automated.
> Execute during QA sprint. Update Status column after each run.

| TC | Title | Category | Why Manual | Steps | Expected | Status | Tester | Date |
|----|-------|----------|-----------|-------|----------|--------|--------|------|
| TC-041 | Cross-browser smoke (T-015) | Cross-browser | CI runs Chromium only; Edge, Firefox and Safari need a human | In latest Chrome, Edge, Firefox and Safari: 1. Open the served app (`npm run dev`, http://localhost:5173) over localhost. 2. Run E2E-001 by hand: upload a screenshot, review, Keep, find it by search. 3. Run E2E-005 by hand: open a note, Worth watching?, enter findings, Classify. 4. Keep a note whose title is `<img src=x onerror=alert(1)>` and whose URL field is `javascript:alert(1)`; open Notes, Graph and the note. | Same results in every browser: the note is kept, search finds it, the verdict shows with its reason; the hostile title is shown as text, no dialog appears, and `javascript:alert(1)` is refused in the URL field | ☐ Pass ☐ Fail ☐ Blocked | | |
