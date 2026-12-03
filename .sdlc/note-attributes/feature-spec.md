# Note Attributes

## TL;DR
- The saved note page shows its screenshot as a **thumbnail** (full size on click), its fields as **attributes edited in place** with **labels beside** the values, and **every action as an icon** with a tooltip and a screen-reader name.
- **Shape:** signed-off prototype v2 (`prototype/v2/index.html`, hash in `progress.yaml`). Scope: the saved note page; the draft review is unchanged.
- **Work type:** enhancement. **Not AI-driven.** No data or storage change.

## Requirements (P0)
| ID | Requirement | Acceptance |
|----|-------------|------------|
| R-001 | Screenshot as a thumbnail | Given a screenshot note, Then its image shows at most 112 px wide beside the title; When clicked, Then the full image opens in a dialog that closes on click or Escape. A link note shows no thumbnail. |
| R-002 | Attributes, not a form | Given a note, Then Title, Text, Tags, Links and Captured show as label/value rows with the label in a column beside the value (stacked below 600 px). No Edit form exists. |
| R-003 | Edit in place | When the user clicks a Title, Text or Tags value (or presses Enter on it), Then that row alone becomes a box; Enter (Ctrl/⌘+Enter for Text) or moving focus away saves; Escape cancels. An empty title is refused with "A note needs a title." and nothing is saved. Tags show as chips. The change survives a reload and search follows it. |
| R-004 | Every action is an icon | On the note page, Delete note, edit/delete link, save/cancel a link edit, Add link to the note, Related add/dismiss, Remove link, and Settings are icon buttons, each with a tooltip and a screen-reader name. The delete confirmation and + New keep their words. |
| R-005 | Add a link to a saved note (edge, kept from today's Edit form) | When the user chooses the Add link icon in the Links row, Then a box opens; a valid http(s) address is added as a link card; anything else is refused with "Each URL must start with http:// or https://.". |

## Impact on existing behaviour
| Today | After | File |
|-------|-------|------|
| Large screenshot above the text | Thumbnail beside the title, full size on click | `src/ui/notes/NoteView.tsx` |
| Edit opens a form for all fields | Each field edits in place; form removed | `NoteView.tsx`, `NoteEditor.tsx`, `useNoteForm.ts` |
| Adding a URL goes through the form | Add link icon in the Links row | `NoteView.tsx` |
| Related, backlinks, link edit and Settings use text buttons | Icon buttons with the same names | `Related.tsx`, `Backlinks.tsx`, `LinkCard.tsx`, `settings/Settings.tsx` |
| Tests open the form with "Edit note" | Tests edit fields in place | `e2e/edit-note.spec.ts`, `storage-full`, `capture-to-search`, `hostile-content` |

## Out of scope
The draft review form; the Notes list; storage.

## Security
No new input or output paths: edits go through `updateNote`'s existing checks (M-12); values render as text (ADR 0006). No callouts.
