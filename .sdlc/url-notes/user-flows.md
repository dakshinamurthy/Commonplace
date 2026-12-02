# URL Notes - User Flows

> Inputs: [feature-spec.md](feature-spec.md) (approved), [technical-design.md](technical-design.md) (approved), prototype v6 (signed off). Security is deferred, so no abuse flows are mapped yet.

## TL;DR

- **8 flows:** 5 main (UF-001 to UF-005), 2 error (UF-006, UF-007), 1 edge (UF-008). Every P0 requirement has at least one.
- The main path is UF-002: **+ New › URL → fetched draft → Keep → link note**.
- A failed fetch (UF-006) always ends in an editable draft, never a dead end.

## Flow Index

| ID | Flow | Kind | Requirements |
|----|------|------|--------------|
| UF-001 | Open + New and choose | Main | R-001 |
| UF-002 | Add a URL, fetched, keep | Main | R-003, R-004, R-006, R-009 |
| UF-003 | Upload a screenshot through + New | Main | R-002 |
| UF-004 | Edit or delete a link on a note or draft | Main | R-007 |
| UF-005 | Edit or delete a note with the icons | Main | R-008 |
| UF-006 | Fetch fails (site refuses, http link, no endpoint, demo) | Error | R-005, D-6, D-9 |
| UF-007 | Invalid input in a dialog | Error | R-002, R-003 |
| UF-008 | The link is already saved | Edge | R-011 |
| — | Export a link note | Main (no screen) | R-010, covered by TC-012 |
| — | YouTube title and channel | Main (no screen) | R-012, covered by TC-005 |

## UF-001 Open + New and choose

```mermaid
flowchart LR
    A[Any screen] --> B[+ New ▾] --> C{Menu}
    C -->|Upload| D[Upload dialog: UF-003]
    C -->|URL| E[URL dialog: UF-002]
    C -->|Escape or click outside| A
```

Exits: a dialog opens (success); the menu closes with nothing changed.

## UF-002 Add a URL, fetched, keep

```mermaid
flowchart LR
    A[URL dialog] -->|paste https link, Add| B[Inbox: link draft, 'Getting the title and summary…']
    B -->|fetched| C[Title and Text filled]
    C -->|edit, Keep| D[Note: LINK in list, link card]
    C -->|Discard| E[Inbox, no draft]
    A -->|Cancel| F[Nothing added]
```

Exits: a link note (success); Discard or Cancel (nothing kept). The draft shows "Title and summary come from the page itself."

## UF-003 Upload a screenshot through + New

```mermaid
flowchart LR
    A[Upload dialog] -->|choose, drop or paste image, Upload| B[Inbox: screenshot draft, OCR as today]
    A -->|Cancel| C[Nothing added]
```

Exits: a screenshot draft; Cancel. Upload is disabled until a file is chosen.

## UF-004 Edit or delete a link

```mermaid
flowchart LR
    A[Link card] -->|pencil| B[Address field, Save / Cancel]
    B -->|Save valid http/s| C[Card shows new address]
    B -->|Save invalid| D[Refused with message; field stays]
    B -->|Cancel or Escape| A
    A -->|bin| E[Card removed]
```

Exits: link changed or removed and saved (note) or kept in the draft; refused edit.

## UF-005 Edit or delete a note with icons

```mermaid
flowchart LR
    A[Note title row] -->|pencil 'Edit note'| B[Editor, as today]
    A -->|bin 'Delete note'| C[Confirm] -->|Yes| D[Notes list]
    C -->|Cancel| A
```

## UF-006 Fetch fails

```mermaid
flowchart LR
    A[Add link] --> B{https and endpoint answers?}
    B -->|http link, demo, static host, site refuses| C["Couldn't get this page's title. Type it yourself."]
    C -->|type title, Keep| D[Link note]
```

Exit: always an editable draft; Keep works once a title is typed.

## UF-007 Invalid input in a dialog

| Input | Message (dialog stays open) |
|-------|-----------------------------|
| URL: not a link | "Paste a full address that starts with http:// or https://." |
| URL: home page `https://x.com` | "x.com is a home page. Paste the address of the page itself." |
| Upload: a link dropped | "That is a link. Use + New › URL to add it." |
| Upload: wrong type or > 10 MB | Today's upload messages |

## UF-008 The link is already saved

A URL draft whose link equals a saved note's link (after `safeHttpUrl`) shows "You may already have this: <title>" with a link to it; Keep still works (D-7).
