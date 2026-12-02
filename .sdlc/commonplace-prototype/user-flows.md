# Commonplace Prototype - User Flows

> Follows `templates/doc-standard.md` in BoB: readable in 15–20 minutes, TL;DR first. Inputs: [feature-spec.md](feature-spec.md), [technical-design.md](technical-design.md), [security-review.md](security-review.md) (hand-off flows UF-SEC-1..6). MVP only: P0 plus the two P1 requirements (R-100, R-101); nothing from spec §5 or R-200.

## TL;DR

- **Primary flow:** upload a screenshot → OCR draft in the Inbox → edit and Keep → find it by search → link, graph and export it; and, separately, type findings into **Worth watching?** → verdict from the rules file.
- **20 flows:** 5 primary, 6 alternative (one P1), 4 error, 2 edge, 3 abuse. All six security abuse/failure flows (UF-SEC-1..6) are mapped.
- **No designs exist.** Every screen below needs a UX sketch before frontend work (list at the end); flows are based on the spec and design only.
- **Open:** none block the test plan. The standalone demo has no OCR: upload shows "Upload needs the served app" (D-13).

## Flow Index

| ID | Flow | Type | Requirements | Security flow |
|----|------|------|--------------|---------------|
| UF-001 | Capture a screenshot into a note | Primary | R-001, R-002, R-003, R-005 | — |
| UF-002 | Find and edit a note | Primary | R-004, R-005, R-006 | — |
| UF-003 | Link a related note, see the backlink | Primary | R-007, R-008 | — |
| UF-004 | Explore notes in the graph | Alternative | R-008 | — |
| UF-005 | Export notes as a Markdown zip | Primary | R-010 | — |
| UF-006 | Ask "Worth watching?" | Primary | R-011, R-012, R-013, R-101 (P1) | — |
| UF-007 | Repeated idea points to the existing note | Alternative | R-009 | — |
| UF-008 | Discard a draft | Alternative | R-003 | — |
| UF-009 | Change the rules without a rebuild | Alternative | R-014 | — |
| UF-010 | Classify in the standalone demo | Alternative | R-016 | — |
| UF-011 | Upload rejected | Error | R-001 | UF-SEC-2 |
| UF-012 | OCR finds nothing, fails or times out | Error | R-002 | — |
| UF-013 | Browser storage is full | Error | R-005 | — |
| UF-014 | Rules file is invalid | Error | R-015 | UF-SEC-3 |
| UF-015 | First use: nothing saved yet | Edge | R-005 (notice) | — |
| UF-016 | Delete all data | Edge | R-005 (D-24) | UF-SEC-5 |
| UF-017 | Hostile text is kept and exported | Abuse | R-002, R-010 | UF-SEC-1 |
| UF-018 | Discard or Delete all while OCR runs | Abuse | R-003 | UF-SEC-4 |
| UF-019 | Framed by a hostile page; crafted route | Abuse | — (D-19, M-2) | UF-SEC-6 |
| UF-020 | Watch a folder (P1, optional) | Alternative | R-100 | — |

Screens are the three hash routes from D-19: **Inbox** `#/inbox`, **Notes** `#/notes/:id`, **Graph** `#/graph`, plus a Settings panel holding **Delete all data**.

---

## UF-001: Capture a screenshot into a note

**Type:** Primary · **Trigger:** user drops or picks an image on the Inbox · **Preconditions:** served app over HTTPS or localhost · **Requirements:** R-001, R-002, R-003, R-005

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Picks `guide.png` (2 MB PNG) | `capture` checks magic bytes, ≤10 MB, ≤25 MP | — |
| 2 | System | Stores draft + image | Draft card shows image, "Reading text…" | none → draft `pending` |
| 3 | System | OCR worker returns text | Text and clickable `https://` links beside the image | `pending` → `done` |
| 4 | User | Edits title, text, tags, URLs; clicks **Keep** | One transaction saves note, deletes draft (M-10) | draft → note |
| 5 | System | Indexes the note | Note opens at `#/notes/<uuid>`; searchable | — |

```mermaid
flowchart TD
    A([Pick image]) --> V{Valid type, size, dimensions?}
    V -- no --> R[UF-011 rejection message]
    V -- yes --> D[Draft saved, OCR queued]
    D --> O{OCR result}
    O -- text --> T[Text + http/https links shown]
    O -- none/fail/timeout --> N[UF-012 'No text found']
    T --> K{Keep or Discard?}
    N --> K
    K -- Keep --> S{Storage write ok?}
    K -- Discard --> X[UF-008]
    S -- yes --> E([Note saved and searchable])
    S -- quota --> F[UF-013 storage full]
```

*Caption: the capture path and the four places it can branch off.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Keep succeeds | Note view with image, text, capture date |
| Cancel | Discard | UF-008 |
| Error | Invalid file / OCR empty / quota | UF-011 / UF-012 / UF-013 |

## UF-002: Find and edit a note

**Type:** Primary · **Trigger:** user types in the Notes search box · **Preconditions:** at least one kept note · **Requirements:** R-004, R-005, R-006

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Types `Agent` | Case-insensitive matches over title, text, tags, URLs | — |
| 2 | User | Opens a result, edits text, clicks **Save** | Validates caps (M-12), saves | note updated |
| 3 | User | Reloads the tab | Same edited note shown | — |

```mermaid
flowchart TD
    A([Type query]) --> M{Any match?}
    M -- no --> E[“No notes match” + clear search]
    M -- yes --> O[Open note]
    O --> W[Edit and Save]
    W --> C{Within caps?}
    C -- no --> R[Field message, nothing saved]
    C -- yes --> P([Saved; survives reload])
```

*Caption: search, then edit with field-level limits.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Save within caps | Change persists after reload |
| Error | Over a cap (e.g. text >100,000 chars) | Message names the field; old value kept |
| Empty | No match | "No notes match" |

## UF-003: Link a related note, see the backlink

**Type:** Primary · **Trigger:** user opens a note with suggestions · **Preconditions:** notes A and B share tag `ai-coding` (or ≥3 non-stop words) · **Requirements:** R-007, R-008

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Opens note A | "Related: B — Shared tag: ai-coding" with **Add link** / **Dismiss** | — |
| 2 | User | Clicks **Add link** | Link A→B saved; B leaves suggestions | link created |
| 3 | User | Opens B | Backlinks list shows A | — |
| 4 | User | Removes the link from A | Link gone from A, backlink gone from B, edge gone from graph | link deleted |

```mermaid
flowchart TD
    A([Open note A]) --> S{Suggestions?}
    S -- none --> N[No related section]
    S -- yes --> C{Add link or Dismiss?}
    C -- Dismiss --> D[Hidden for this view]
    C -- Add link --> L[Link A→B saved]
    L --> B([B shows backlink to A])
    B --> R[Remove link] --> G([Both views and edge removed])
```

*Caption: a suggestion becomes a link; backlinks are derived, so one removal clears both.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Add link | Link on A, backlink on B |
| Cancel | Dismiss | No link |

## UF-004: Explore notes in the graph

**Type:** Alternative (to opening via search) · **Trigger:** user opens **Graph** · **Preconditions:** A linked to B · **Requirements:** R-008

```mermaid
flowchart TD
    A([Open #/graph]) --> L{Graph library loads?}
    L -- yes --> G[Nodes A, B and edge A–B]
    G --> C[Click node B] --> N([#/notes/B opens])
    L -- no --> F([List view still works])
```

*Caption: the graph opens notes; if it fails the list stays usable.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Click a node | That note opens |
| Error | Graph fails to render | Notes list remains; error logged with a static message (M-14) |

## UF-005: Export notes as a Markdown zip

**Type:** Primary · **Trigger:** user clicks **Export** · **Preconditions:** kept notes, some linked, with images · **Requirements:** R-010

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Clicks **Export** | Builds `commonplace-export.zip` | — |
| 2 | System | Writes one `.md` per note | Front matter `title`, `tags`, `captured`, `source` (JSON-quoted, M-3); body escaped | — |
| 3 | System | Writes links | Standard relative links `[Note B](note-b.md)` using final safe filenames (M-4, D-17) — no wiki links | — |
| 4 | System | Writes images | `attachments/<uuid>.<ext>` referenced by relative path | Browser downloads zip |

```mermaid
flowchart TD
    A([Click Export]) --> Z{Any notes?}
    Z -- no --> E[“Nothing to export yet”]
    Z -- yes --> F[safeFilename per note, clash -2, -3]
    F --> M[Front matter + escaped body + relative links]
    M --> I[attachments/uuid.ext]
    I --> D([Zip downloaded])
```

*Caption: export builds safe names first so links can use them.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | ≥1 note | Zip downloaded |
| Empty | No notes | "Nothing to export yet" |

## UF-006: Ask "Worth watching?"

**Type:** Primary · **Trigger:** user opens **Worth watching?** on a note · **Preconditions:** served app, default rules · **Requirements:** R-011, R-012, R-013, R-101 (P1)

| # | Actor | Action | System response | State change |
|---|-------|--------|-----------------|--------------|
| 1 | User | Enters goal, reviewed = transcript, segment 10:38–16:40, off-goal = yes, claims with status | Validates findings (type guard, caps) | findings saved on note |
| 2 | User | Clicks **Classify** | Fetches `/rules/viewing-rules.md` (`no-store`), parses, first match wins | — |
| 3 | System | Shows result | "Based on your findings" · **Skim · 10:38–16:40** + reason naming goal and what was reviewed; separate claim-support list (status + timestamp) | — |
| 4 | System (P1) | Shows matched row | "Matched rule row 3" | — |

```mermaid
flowchart TD
    A([Enter findings]) --> V{Findings valid?}
    V -- no --> FE[Field message]
    V -- yes --> L[Load rules: custom in tab, else fetch no-store]
    L --> P{Rules valid?}
    P -- no --> RE[UF-014 rules error, no verdict]
    P -- yes --> C[First matching row]
    C --> O([Verdict + reason; claims listed separately])
```

*Caption: classification reads the rules fresh every time; only the verdict comes from the rules (D-20).*

| Decision | Options | Criteria |
|----------|---------|----------|
| Which verdict | Not enough evidence / Go to the source / Skim / Watch / Skip | First row whose AND-conditions all hold; `always` row last |

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Valid findings and rules | Verdict, reason, claim list |
| Error | Invalid rules / rules fetch fails | Readable error, no verdict |

## UF-007: Repeated idea points to the existing note

**Type:** Alternative (within UF-001 review) · **Trigger:** a draft's word set has Jaccard ≥0.6 with a kept note · **Requirements:** R-009

```mermaid
flowchart TD
    A([Draft reviewed]) --> J{Jaccard ≥ 0.6 with a note?}
    J -- no --> K[Normal review]
    J -- yes --> H[“You may already have this: Title” link]
    H --> O{User choice}
    O -- open link --> N([Existing note opens; draft stays in Inbox])
    O -- Keep anyway --> K
```

*Caption: the hint never blocks Keep.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Hint clicked | Existing note opens, draft kept in Inbox |
| Alternative | Keep anyway | New note saved |

## UF-008: Discard a draft

**Type:** Alternative · **Trigger:** **Discard** on a draft · **Requirements:** R-003

```mermaid
flowchart TD
    A([Click Discard]) --> C[Cancel OCR job, bump generation token]
    C --> D[Delete draft + image in one transaction]
    D --> E([Inbox no longer shows it; reload confirms])
```

*Caption: discard removes the draft and its image together.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Always | Draft and image gone |

## UF-009: Change the rules without a rebuild

**Type:** Alternative · **Trigger:** rules file edited on the host, or **Load rules file** picked · **Requirements:** R-014

```mermaid
flowchart TD
    A([Classify again]) --> Q{Custom file loaded in this tab?}
    Q -- yes --> C[Use in-memory custom rules; banner “Custom rules: name”]
    Q -- no --> F[fetch /rules/viewing-rules.md, cache no-store]
    C --> R([New verdict])
    F --> R
    L([Load .md ≤256 KB]) --> Q
```

*Caption: edits on the host apply on the next click; a custom file applies to this tab only.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Rules valid | Verdict reflects the edited/custom rules |
| Error | File >256 KB or invalid | UF-014 |
| Reset | Reload tab | Custom file forgotten; served rules used |

## UF-010: Classify in the standalone demo

**Type:** Alternative · **Trigger:** user opens `commonplace-demo.html` from disk (`file://`) · **Requirements:** R-016 (D-13)

```mermaid
flowchart TD
    A([Open demo file]) --> B[Banner: demo, do not store sensitive screenshots]
    B --> U{Upload?}
    U -- tried --> X([“Upload needs the served app”; nothing stored])
    B --> W[Worth watching? with embedded default rules]
    W --> V([Verdict])
    W --> L[Load custom rules file] --> V
```

*Caption: the demo has no OCR; classification works with embedded or loaded rules.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Classify | Verdict from embedded rules |
| Blocked | Upload attempted | "Upload needs the served app" |

## UF-011: Upload rejected

**Type:** Error · **Trigger:** non-image, >10 MB, unknown magic bytes, or >25 MP declared in the header · **Requirements:** R-001 · **Security:** UF-SEC-2

```mermaid
flowchart TD
    A([Pick file]) --> M{Magic bytes PNG/JPEG/WebP RIFF?}
    M -- no --> R
    M -- yes --> S{≤ 10 MB?}
    S -- no --> R
    S -- yes --> D{Header ≤ 25 MP? read before decode}
    D -- no --> R2[“Image is too large: max 25 megapixels”]
    D -- yes --> OK([UF-001 continues])
    R[“File must be a PNG, JPEG or WebP under 10 MB”] --> N([Nothing stored])
    R2 --> N
```

*Caption: three checks, all before decoding or storing. The 25 MP message wording is a plan decision (spec gives only the R-001 text).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Any check fails | Message shown, no draft, no blob |

## UF-012: OCR finds nothing, fails or times out

**Type:** Error · **Trigger:** worker returns empty text, throws, or exceeds 60 s · **Requirements:** R-002

```mermaid
flowchart TD
    A([OCR job]) --> R{Result}
    R -- empty --> N[status done, text empty]
    R -- error --> F[status failed, worker recreated]
    R -- 60 s timeout --> F
    N --> M([“No text found”; Keep still allowed])
    F --> M
```

*Caption: every OCR failure ends in a keepable image-only draft.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Degraded success | Any non-text result | Draft shows image and "No text found"; Keep works |

## UF-013: Browser storage is full

**Type:** Error · **Trigger:** `QuotaExceededError` on save · **Requirements:** R-005 (D-23)

```mermaid
flowchart TD
    A([Keep or upload]) --> W{Write ok?}
    W -- yes --> S([Saved])
    W -- QuotaExceededError --> K[Draft held in memory]
    K --> M([“Browser storage is full — export and remove notes” + Export button])
```

*Caption: a full disk never loses the draft in front of the user.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Quota | Message + Export; draft still on screen |

## UF-014: Rules file is invalid

**Type:** Error · **Trigger:** unknown verdict, malformed table, missing `always` row, unknown or prototype field (`__proto__`), caps exceeded (256 KB, 200 rows, 10 conditions, 500 chars/cell, 50 placeholders), or fetch fails · **Requirements:** R-015 · **Security:** UF-SEC-3

```mermaid
flowchart TD
    A([Classify]) --> Z{Size ≤ 256 KB checked before read?}
    Z -- no --> E
    Z -- yes --> P{Parses within row and cell caps, known fields?}
    P -- no --> E[“Rules error, row N: …expected …”]
    P -- yes --> V([Verdict])
    E --> X([No verdict; previous rules not used])
```

*Caption: any rules problem yields a row-level error and no verdict (D-22).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Any rule fault | e.g. "Rules error, row 4: unknown verdict 'Maybe' (expected Watch, Skim, Go to the source, Skip, Not enough evidence)" |

## UF-015: First use: nothing saved yet

**Type:** Edge (empty state) · **Trigger:** first visit · **Requirements:** R-005 notice (D-24)

```mermaid
flowchart TD
    A([Open app]) --> C{Secure context?}
    C -- no --> I([“Open over HTTPS or localhost”])
    C -- yes --> E[Inbox empty: “No notes yet — upload a screenshot”]
    E --> N([Notice: data lives only in this browser; anyone using this profile can read it — export regularly])
```

*Caption: empty states and the privacy notice; insecure contexts stop early (M-15).*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Secure context | Empty Inbox, Notes, Graph with guidance |
| Error | `http://<lan-ip>` | Insecure-context message |

## UF-016: Delete all data

**Type:** Edge · **Trigger:** Settings → **Delete all data** · **Requirements:** R-005 (D-24, M-11) · **Security:** UF-SEC-5

```mermaid
flowchart TD
    A([Delete all data]) --> C{Confirm?}
    C -- no --> K([Nothing changes])
    C -- yes --> J[Cancel OCR, close DB, deleteDatabase]
    J --> B{Blocked by another tab?}
    B -- yes --> M([“Close other Commonplace tabs”; data intact])
    B -- no --> R[Clear index, revoke blob URLs, reload]
    R --> E([Empty app])
```

*Caption: deletion is confirmed, complete, and honest when another tab blocks it.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Confirmed, not blocked | All stores, index and blob URLs gone |
| Cancel | Not confirmed | No change |
| Error | Other tab open | Message; nothing half-deleted |

## UF-017: Hostile text is kept and exported

**Type:** Abuse · **Trigger:** screenshot or typed text containing `javascript:alert(1)`, `<img src=x onerror=alert(1)>`, a ```` ```dataviewjs ```` fence, `<% %>`, `[[x]]`, or a title with a newline and `---` · **Requirements:** R-002, R-010 · **Security:** UF-SEC-1 (F-3, F-7)

```mermaid
flowchart TD
    A([Hostile text in draft or note]) --> U{safeHttpUrl passes?}
    U -- no --> T[Shown as plain text, not a link]
    U -- yes --> L[Link with rel noopener noreferrer]
    T --> R[All text rendered as text, never HTML]
    L --> R
    R --> X[Export: JSON front matter, escapeBody]
    X --> Z([Zip opens inert in any viewer])
```

*Caption: hostile content is inert in the app and in the export.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Always | No script runs; dead links; export escaped |

## UF-018: Discard or Delete all while OCR runs

**Type:** Abuse / race · **Trigger:** Discard or Delete all before OCR finishes; or Keep clicked in two tabs · **Requirements:** R-003 · **Security:** UF-SEC-4 (F-10)

```mermaid
flowchart TD
    A([OCR in progress]) --> D[Discard / Delete all]
    D --> G[Job cancelled, generation token bumped]
    G --> O[OCR result arrives]
    O --> C{Token current and draft exists?}
    C -- no --> N([Result dropped; no draft reappears])
    C -- yes --> W[updateDraftIfExists]
```

*Caption: late OCR results can't resurrect a draft; Keep is one transaction so two tabs can't duplicate it.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | Always | No ghost draft; at most one note per draft |

## UF-019: Framed by a hostile page; crafted route

**Type:** Abuse · **Trigger:** app loaded in a third-party `<iframe>`; or a link to `#/notes/<script>alert(1)</script>` · **Security:** UF-SEC-6 (F-2), TC-SEC-015

```mermaid
flowchart TD
    A([Request]) --> F{Framed?}
    F -- yes --> X([Refused by frame-ancestors 'none'])
    F -- no --> R{Route id is a UUID?}
    R -- no --> N([“Note not found”; no DB call; id not echoed])
    R -- yes --> D{Note exists?}
    D -- no --> N
    D -- yes --> V([Note view])
```

*Caption: framing is refused by the host header; route ids are validated before use.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Error | Framed | Browser refuses to render |
| Error | Bad or unknown id | "Note not found" |

## UF-020: Watch a folder (P1, optional)

**Type:** Alternative (P1) · **Trigger:** **Watch folder** · **Requirements:** R-100 (D-16, M-13)

```mermaid
flowchart TD
    A([Open Inbox]) --> S{showDirectoryPicker supported?}
    S -- no --> H([Control hidden: “Folder watch needs Chrome or Edge”])
    S -- yes --> P[Pick folder, read mode]
    P --> W[Poll every 5 s while tab open]
    W --> N{New file after watch start, size stable?}
    N -- yes, ≤10 per poll --> V[Same validation as upload] --> D([Draft within 10 s])
    N -- no --> W
```

*Caption: only files newer than the watch start, with stable size, become drafts.*

| Exit | Condition | Outcome |
|------|-----------|---------|
| Success | New valid image | Draft within 10 s |
| Unsupported | Firefox/Safari | Control hidden with message |
| Error | Invalid file | UF-011 message; skipped |

---

## UX Validation

No UX designs were provided. User flows are based solely on the PRD and technical design. These screens and states need a UX sketch before frontend implementation (user to check):

| Screen / state | Flows |
|----------------|-------|
| Inbox: upload area, draft card (image beside extraction), repeated-idea hint, error banners | UF-001, 007, 008, 011, 012, 013 |
| Notes: search, list, note view with related, links, backlinks | UF-002, UF-003 |
| Worth watching? panel: findings form, verdict, claim list, custom-rules banner, rules error | UF-006, 009, 014 |
| Graph view and its fallback | UF-004 |
| Settings: Delete all data with confirm; privacy notice; empty states; insecure-context page | UF-015, UF-016 |
| Demo banner and disabled upload | UF-010 |

Recommendation: the flows above need UX design before the frontend tasks start; for a prototype, a one-page wireframe per screen is enough.

## Requirement Traceability

| Requirement | Flows | Coverage |
|-------------|-------|----------|
| R-001 | UF-001, UF-011 | Full |
| R-002 | UF-001, UF-012, UF-017 | Full |
| R-003 | UF-001, UF-008, UF-018 | Full |
| R-004 | UF-002 | Full |
| R-005 | UF-001, UF-002, UF-013, UF-015, UF-016 | Full |
| R-006 | UF-002 | Full |
| R-007 | UF-003 | Full |
| R-008 | UF-003, UF-004 | Full |
| R-009 | UF-007 | Full |
| R-010 | UF-005, UF-017 | Full |
| R-011 | UF-006 | Full |
| R-012 | UF-006 | Full |
| R-013 | UF-006 | Full |
| R-014 | UF-009 | Full |
| R-015 | UF-014 | Full |
| R-016 | UF-010 | Full |
| R-100 (P1) | UF-020 | Full |
| R-101 (P1) | UF-006 step 4 | Full |

| Security hand-off flow | Mapped to |
|------------------------|-----------|
| UF-SEC-1 hostile text kept and exported | UF-017 |
| UF-SEC-2 30000×30000 image | UF-011 |
| UF-SEC-3 hostile custom rules; valid custom banner | UF-014, UF-009 |
| UF-SEC-4 Discard / Delete all during OCR | UF-018 |
| UF-SEC-5 Delete all with a second tab | UF-016 |
| UF-SEC-6 hostile iframe | UF-019 |

## Uncovered Requirements

None. R-200 and everything in spec §5 are deferred and deliberately have no flow. Concurrent multi-user editing does not apply (single user); the two-tab case is UF-016 and UF-018.
