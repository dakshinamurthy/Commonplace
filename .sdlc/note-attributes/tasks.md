# Note Attributes - Tasks

| ID | Task | Requirements | Tests |
|----|------|--------------|-------|
| T-001 | Thumbnail with a full-size dialog | R-001 | E2E-001 |
| T-002 | Attributes edited in place, labels beside; form removed; Add link | R-002, R-003, R-005 | E2E-002, E2E-003, E2E-004 |
| T-003 | Icons for every action on the page | R-004 | E2E-005 |

- **E2E-001:** a screenshot note's image is ≤ 112 px wide; clicking opens the dialog; Escape closes it; a link note has no thumbnail.
- **E2E-002:** title, text and tags edit in place (Enter, Ctrl/⌘+Enter, blur), Escape cancels, an empty title is refused, all survive a reload, search finds the new title; no "Edit note" form exists; labels sit beside values.
- **E2E-003:** Add link adds a valid link card and refuses `javascript:x`.
- **E2E-004:** existing edit, storage-full, capture-to-search and hostile-content tests pass editing in place.
- **E2E-005:** every button in the note article and the Settings control is an icon (svg, no visible text) with an accessible name and a tooltip, except the delete confirmation and + New.
