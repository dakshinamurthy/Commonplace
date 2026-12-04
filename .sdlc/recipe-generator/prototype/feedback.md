# Recipe generator: prototype feedback

Request (2026-12-03, verbatim): "Recipe generator (feature slug: recipe-generator): the user types a set of steps they want done for an outcome, or uploads an image of handwritten/screenshotted steps, and Commonplace turns it into an automated recipe. Each recipe is paired with a tool such as a browser and runs as a Claude Code automation, using Claude Code as the harness."

Questions (proposed with v1; the user can change them in the first round):
- Q1 Start: is "+ → Recipe" with two tabs (Type the steps / From an image) the right way in, and does a Recipes tab belong beside Inbox and Notes?
- Q2 Review: is a check-before-saving screen (title, outcome, tool, editable steps, with notes under risky or vague steps) enough to trust what Claude Code will do?
- Q3 Run: Variant A (Commonplace gives you a `claude` command and a recipe file to run yourself) or Variant B (Commonplace starts Claude Code through a local helper, shows each step live and asks before log-ins and changes)?

Flows covered: typed steps → review → save → run; image → reading → review → save → run with Allow/Deny; Recipes list → open → run or delete; empty input error; Deny stops the run.

## v1 (2026-12-03)

Feedback (2026-12-03, verbatim): "Use prototype/examples/naukri-tips.jpg (a screenshot of six Naukri profile tips) as the 'From an image' sample instead of the handwritten note. Add: (1) Inputs: a 'what this recipe needs from you' section asked once (e.g. target role, experience, notice period, resume file). (2) Schedules: a step or recipe can repeat (e.g. 'refresh profile weekly'), still asking before changes. (3) A 'you do this' step type for things the run must never do, such as one-time codes or verification; the run checks and tells the user. Each generated step from the image should be classed as automatable, asks before this step, repeating, or you do this. Also fix: the generated title is cut off mid-sentence; the + button should sit at the top right like the real app."

| # | Feedback | Mark | Where in v2 |
|---|----------|------|-------------|
| F1 | Naukri screenshot as the image sample | change | New recipe → From an image → "use the sample"; reading screen shows the screenshot |
| F2 | Inputs: "what this recipe needs from you", asked once | change | Review: section under the attributes; Run: asked once before the first run if blank, then saved; Recipe: "Needs from you" row with Change |
| F3 | Schedules: a step or a recipe can repeat, still asking before changes | change | Review: "Whole recipe runs" select, and a Repeats kind per step with Daily/Weekly; Recipe: "Repeats" row; "Try the next weekly run now" runs only the repeating step and still asks |
| F4 | "You do this" step kind; the run checks and tells the user | change | Run: the step shows what Claude Code found (e.g. mobile not verified) with "I've done it, check again" or "Later"; skipped ones are listed under "Left for you" |
| F5 | Every step from the image classed: automatable, asks before, repeating, you do this | change | Review: a kind chip and picker on each step, a count per kind above the steps, and which tip each step came from |
| F6 | Generated title cut off mid-sentence | change | Image: "Get your Naukri profile to 100%"; typed: the whole first clause ("Collect AI posts from Hacker News front page"), no character cut |
| F7 | + at the top right like the real app | change | v1 bug: the menu box was a third item in the title row, so + sat in the middle. v2 copies `TitleRow` in `src/ui/App.tsx`: + and Settings together at the right; Escape or a click outside closes the menu |
| F8 | The run must never do one-time codes or verification | requirement | For spec: a hard rule in the recipe file Claude Code gets, not only a step kind; also stated in the footer |

Not answered in this round, carried to v2: Q1 (way in), Q2 (is the review screen enough), Q3 (variant A or B).

Questions for v2 (proposed):
- Q4 Inputs: is asking once (on the review screen or before the first run) and saving them with the recipe right, and should the resume file stay on this computer only?
- Q5 Step kinds: do the four kinds read clearly, and is the image recipe's split (2 automatic, 3 asks, 1 repeats, 2 you do this) what you'd expect from the six tips?
- Q6 Repeats: when a scheduled run reaches a step that asks and you're away, v2 says it waits for you under Recipes. Right, or should it skip and tell you?

Found while building v2: repeats only work if Commonplace starts the run, so Variant A (copy a command) can't repeat. This bears on Q3.

## v2 (2026-12-03)

Feedback (2026-12-03, verbatim): "User feedback on prototype v2: it feels like a form filler. Make v3 and stop for sign-off; record this in prototype/feedback.md. Direction: (1) The recipe reads like a short note, not a form: a few plain sentences, e.g. 'Every Monday, check 10-15 Data Analyst job ads, add the skills they ask for, refresh your headline, and remind you to verify your phone.' Editable parts (day, role, etc.) are underlined; click one to change it inline, like the signed-off note page's click-to-edit attributes. (2) Infer before asking: role, experience and skills come from the resume or past notes; ask only what can't be found, as one short inline question (e.g. 'What's your notice period?'). No input field grid. (3) Step kinds are small icons (hand = asks first, loop = repeats, person = you do this, none = automatic), clicked to change like tag chips; no per-step dropdowns. (4) Fewer choices up front: Browser is the default tool, the schedule only appears when something repeats. Keep v2's step kinds, repeats and never-handle-codes rule underneath; only the presentation changes."

| # | Feedback | Mark | Where in v3 |
|---|----------|------|-------------|
| F9 | v2 feels like a form filler | change | Review and the saved recipe are one card: the title, then a short note. The attribute grid, Outcome field, input grid and step list with selects are gone |
| F10 | The recipe reads as a few plain sentences; underlined parts edit inline like the note page | change | Note: "Every **Monday**, check **10–15** **Data Analyst** job ads… The first time, also upload **resume-generic.pdf**…". Click an underlined part: a text box or a short list in place. Enter or a choice saves, Escape cancels, clicking away saves, and focus returns to the word (as `NoteAttributes.tsx`, design D-3). The title in the band edits the same way. A step's wording is changed from its mark (pencil) |
| F11 | Infer role, experience and skills from the resume or past notes; ask only what can't be found, one short inline question; no field grid | change | Role, experience, skills and the resume file come from "resume-generic.pdf in your Notes" (one line under the note says so; hover a word to see where it came from). The notice period can't be found, so one question sits above the note: "What's your notice period?" with five answer chips. If it's still unanswered at Run, the same question shows before the first run. The typed sample asks nothing |
| F12 | Step kinds are small marks (hand, loop, person, none = automatic), changed like tag chips; no per-step dropdowns | change | A mark after each clause; click it for a row of four chips (Automatic, Asks first, Repeats, You do this) plus Edit wording and Remove. An automatic step has no mark; a faint dotted one shows on hover or keyboard focus so it can still be changed. A one-line key sits under the note |
| F13 | Browser is the default tool; the schedule appears only when something repeats | change | The tool is one underlined word in the last line ("Uses your **browser**, with the sign-ins already there"). "Every Monday," leads the note only while a step repeats; mark none as repeating and the sentence and day disappear |
| F14 | Keep v2's step kinds, repeats and never-handle-codes rule underneath | requirement | For spec: the model is v2's. "What Claude Code gets" under the note shows the recipe file with each step's kind and the rule. The run screen works as in v2 (asks before changes, checks you-do-this steps, Deny stops) |

Changes made to fit the note form (please confirm or correct):
- v2's "Whole recipe runs" setting is gone. A recipe that repeats as a whole is now one where every step has the loop mark (the typed "Every Monday…" sample works this way). A repeating step asks first only if it changes something; v2 asked on every repeating step.
- The Naukri steps are reworded as clauses, and tip 3 (refresh weekly) is folded into the weekly headline refresh: 7 steps instead of 8.
- The outcome is no longer shown on screen; it stays in the recipe file Claude Code gets.

Still open from earlier rounds: Q1 (way in), Q2 (is the review screen enough), Q3 (variant A or B), Q4 (asking once and keeping the resume on this computer), Q5 (do the kinds read clearly), Q6 (scheduled run reaches an asking step while you're away: wait or skip).

Questions for v3 (proposed):
- Q7 Note: does the recipe now read like a note, and is the "Every Monday… / The first time, also…" split clear?
- Q8 Asking: is one inline question (and the same one before the first run) the right amount, and is the "Filled in from…" line enough to trust what was inferred?

## v3 (2026-12-03)

Feedback (2026-12-03, verbatim): "User feedback for v4 (keep v3's note style; record in prototype/feedback.md; stop for sign-off): the final outcome of a recipe can be (a) a widget kept in Commonplace, e.g. a 'Naukri profile health' card with a Run button and its last result, (b) a script in a language of the user's choice (e.g. Python, Node, shell) that runs on its own, or (c) a tool for a Claude Code skill: the script packaged so a skill can call it. Add the output choice at the end of the note as one more underlined phrase ('Make it a widget / script / skill tool'), not a form, with a preview of what gets generated (the widget card, the script file, or the skill folder with SKILL.md plus the tool). Keep the never-handle-codes rule in every output."

| # | Feedback | Mark | Where in v4 |
|---|----------|------|-------------|
| F15 | (a) A widget kept in Commonplace: a card with a Run button and its last result | change | Note ends "Make it a **widget** called **Naukri profile health**, kept in Commonplace with a Run button and its last result." Preview: the card itself. Saved widgets sit as cards above the Recipes list; Run starts the recipe and the card shows the result ("90% · mobile not verified", Last run Thu 3 Dec) |
| F16 | (b) A script in the user's language (Python, Node, shell) that runs on its own | change | "Make it a **Python** **script** called **Naukri profile health** that runs on its own." Preview: the file name and the whole file; the language word switches it to Node (`.mjs`) or shell (`.sh`). Each step goes to `claude -p --chrome`; steps that change something ask `Allow? [y/N]` in the terminal; "you do this" steps only check. Under it: the run command and, when something repeats, a crontab line for the day. Save writes it to `~/Commonplace/scripts/` |
| F17 | (c) A skill tool: the script packaged so a Claude Code skill can call it | change | "Make it a **skill tool** in **Python** called **Naukri profile health**, so a Claude Code skill can call it." Preview: the folder tree (`~/.claude/skills/naukri-profile-health/` with `SKILL.md` and `tools/naukri_profile_health.py`), SKILL.md in full, the tool behind a toggle |
| F18 | The choice is one more underlined phrase at the end of the note, not a form, with a preview | change | The phrase is the note's last line and edits like every other underlined part (click, pick, Escape cancels). The preview box under the note shows only the current choice and updates as you change it. v3's "What Claude Code gets" now sits inside the widget preview |
| F19 | The never-handle-codes rule in every output | requirement | For spec: the rule is in the recipe file (widget), a `RULE` constant sent with every step (script, all three languages), and SKILL.md's Rules plus the tool (skill tool). The prototype shows it in each preview |

Changes made to fit (please confirm or correct):
- The name is its own underlined part, shared by all three: the widget's title, the script's file name (`naukri_profile_health.py`, `naukri-profile-health.mjs` / `.sh`) and the skill folder. It defaults to the recipe title; the Naukri sample uses "Naukri profile health".
- The language appears in the note only for a script or a skill tool. Widget is the default.
- The recipe page's Run (variants A/B) stays for every output, so a script or skill can be tried from Commonplace first.

Found while building v4 (for spec, or questions below):
- A script "runs on its own", but its steps still need Claude Code: the script calls `claude -p` per step. Replaying fixed browser clicks without Claude Code would break when Naukri changes its pages.
- A script's asking steps need someone at the terminal, so a cron-scheduled script stops at the first change unless you're there.
- A skill calls its tool without a terminal, so the tool's `Allow? [y/N]` can't be answered. v4's SKILL.md has Claude Code ask in chat first; the real tool needs another way to receive the yes (e.g. `--allow 2,3`).
- Writing into `~/.claude/skills/` and `~/Commonplace/scripts/` on Save puts files outside Commonplace's data; spec should say when and where.

Still open from earlier rounds: Q1–Q8.

Questions for v4 (proposed):
- Q9 Output: does "Make it a widget / script / skill tool" at the end read as part of the note, and is the preview the right amount (whole file, whole SKILL.md)?
- Q10 Scripts: is "each step goes to Claude Code" right for a script that runs on its own, and how should a scheduled script handle steps that ask?
- Q11 Widgets: do widget cards belong at the top of the Recipes page, or somewhere else (Inbox, a home screen)?

## v4 (2026-12-03)

Feedback (2026-12-04, verbatim): "represent the recipe as a series of pipes joined together, like a Unix pipeline. Each step is a pipe segment with a short verb label (read job ads -> rank skills -> update Key Skills -> refresh headline -> check verification -> score); what flows between segments shows on the joint ('15 job ads', 'top 10 skills', 'headline text'). Step-kind marks sit on the segment (hand = valve that waits for your yes, loop = segment that repeats, person = a gap you fill); inferred inputs feed the first pipe; the output choice (widget / script / skill tool) is the tap at the end. Click a segment to edit it in place; segments can be dragged, inserted or removed. Horizontal on wide screens, vertical on narrow, keyboard accessible. Keep v4's note only as a one-line plain summary above the pipeline. Show it for the Naukri sample."

| # | Feedback | Mark | Where in v5 |
|---|----------|------|-------------|
| F20 | The recipe is a series of pipes joined together, like a Unix pipeline | change | Review and recipe screens: the note is replaced by a pipeline: feed → pipes and joints → tap |
| F21 | Each step is a pipe segment with a short verb label | change | Each step has a `verb` (Naukri: read job ads → rank skills → update Key Skills → refresh headline → upload resume → check verification → score). Typed steps get the first two meaningful words; the typed sample has hand-written labels |
| F22 | What flows between segments shows on the joint | change | Each step's `out` shows on the joint after it ("10–15 job ads", "top 10 skills", "Key Skills saved", "headline text", …) |
| F23 | Step-kind marks sit on the segment | change | Hand = a valve on top of the pipe (asks first, or a repeating step that changes something); loop = a badge under the pipe; person = a dashed pipe (a gap) with the person mark; plain pipe = automatic. A key under the pipeline explains them |
| F24 | Inferred inputs feed the first pipe | change | "Feeds in" box at the left: Every **Monday** (only when something repeats), then role, experience, skills, resume and notice period as underlined parts; "From resume-generic.pdf…" or "1 to fill in". The one short question (notice period) stays above the pipeline until answered |
| F25 | The output choice is the tap at the end | change | A tap drawn at the right end: "Makes a **widget** called **Naukri profile health**" (with "in **Python**" for a script or skill tool). The preview under it follows the choice as in v4 |
| F26 | Click a segment to edit it in place | change | The pipe widens into an editor where it sits: pipe label, what it does (with the underlined parts and a pencil), kind chips, "add a valve" for a repeating step, what it passes on, ← Earlier / Later →, Remove, Done. Enter or Escape closes it |
| F27 | Segments can be dragged, inserted or removed | change | Drag a pipe onto another pipe to take its place, or onto a joint to go between two pipes. + on any joint inserts an empty pipe there (left empty, it disappears on close). Remove, or Delete on a focused pipe, removes it with Undo |
| F28 | Horizontal on wide screens, vertical on narrow | change | Left to right above 760 px (the page widens on these two screens); top to bottom below, with joints running down and the flow text beside them |
| F29 | Keyboard accessible | change | Each pipe is a button: arrows walk the pipes, Enter opens, Alt+arrows move it, Delete removes (Undo), Escape closes the editor; focus returns to the pipe. Labels read "Step 2 of 7: rank skills. loop: repeats every Monday. …" |
| F30 | v4's note only as a one-line plain summary above the pipeline | change | "Every Monday: read job ads, rank skills, update Key Skills, refresh headline and score; the first time, also upload resume and check verification. Makes a widget called Naukri profile health." Plain text, not editable (the pipes are) |
| F31 | Show it for the Naukri sample | change | The prototype bar has a "Naukri sample" button that opens it directly; the + → Recipe → From an image → sample path still works |

Changes made to fit (please confirm or correct):
- Your list has six pipes; v5 keeps a seventh, **upload resume** (Tip 5, asks first, first time only), between refresh headline and check verification. Remove it with one click if you don't want it.
- The joint after "read job ads" says "10–15 job ads", the range from Tip 1, rather than "15 job ads".
- Steps that run only the first time carry a small "first time only" under the pipe, since the loop mark alone doesn't say which pipes skip the weekly runs.
- During a run (variant B) the pipes light up too: done pipes fill green, the current one glows, a gap left for you turns dashed. The step log stays underneath.
- Tool and the never-handle-codes rule stay as one line under the pipeline, not on a pipe.

Not checked in this round: the click-through (`v5-smoke.mjs`) is written but wasn't run, because running Node needed an approval this session didn't get. Run `node prototype/v5-smoke.mjs` to check it; it also saves screenshots (wide, editing, narrow, running) in `v5/`.

Still open from earlier rounds: Q1–Q11.

Questions for v5 (proposed):
- Q12 Pipeline: does the pipe read faster than the note, and are the joints' flow labels worth editing per step, or should they be generated only?
- Q13 Marks: is the valve on top, the loop underneath and the dashed gap clear without the key, or should the key stay?
- Q14 Narrow: on a phone, is the vertical pipe with flow text beside the joints readable, or should the joints carry less?

## v5 (2026-12-04)

Signed off (2026-12-04, verbatim): "V5 looks good". This meets the prototype DoD (DoD-1). Next: the spike lane's thin build. Q1–Q14 were not answered in words; the ones the build can't proceed without are asked before building.
