# Note Attributes: Technical Design

## TL;DR
UI-only change on the note page, built from prototype v2. No data, storage or endpoint change.

## Decision Log
| ID | Decision | Rejected | Why |
|----|----------|----------|-----|
| D-1 | `Thumbnail` component: the existing attachment URL in a 112 px button; a `<dialog>` shows the full image (no close() on effect cleanup, as `UrlDialog`) | CSS-only zoom | Keyboard and screen-reader friendly; matches the app's dialogs |
| D-2 | `NoteAttributes` renders a two-column grid (`.attrs`: label column, value column); `Attribute` holds one row's show/edit state; saves through `updateNote` with the whole note so the existing checks apply | Keep `NoteEditor` and restyle it | The user asked for no form; one row at a time keeps edits small |
| D-3 | Saving rules: Enter saves single-line fields, Ctrl/⌘+Enter or blur saves Text, Escape cancels; blur saves (not cancels) so clicking away never loses typing | Blur cancels | Matches prototype v2 and is the safer default |
| D-4 | `NoteEditor` and `useNoteForm` are removed; the delete flow stays in `DeleteNote` | Keep the form behind a menu | No caller remains |
| D-5 | Icons: extend `Icon.tsx` with `check`, `x`, `linkPlus`, `unlink`, `gear`, `plus` (Lucide shapes, inline) | An icon library | Same as URL notes D-5 |
| D-6 | Add link to a saved note: a plus icon in the Links row opens an in-row box, saved through `updateNote` (edge: not in v2, kept from today's form) | Drop the ability | Removing the form would otherwise remove it silently |

## Changes by layer
- `src/ui/notes/NoteView.tsx`: header (thumbnail, title, meta line, Delete icon); `NoteAttributes`; links row with `LinkCard`s and Add link; `RelatedPanels` unchanged in place.
- New: `src/ui/notes/Thumbnail.tsx`, `src/ui/notes/NoteAttributes.tsx` (Title, Text, Tags, Captured rows).
- `src/ui/LinkCard.tsx`: Save/Cancel become check/x icon buttons named "Save link" and "Cancel".
- `Related.tsx`, `Backlinks.tsx`: icon buttons keep their current `aria-label`s.
- `settings/Settings.tsx`: a gear icon button named "Settings".
- `app.css`: `.attrs`, `.thumb`, row and chip styles on the tokens.

## Testing
E2E: thumbnail and dialog; in-place edit of title, text and tags (save, Escape, blur, refusal, reload); add link; icons have names and tooltips. Existing tests that opened the form edit in place instead; none is weakened.

## Source control
Branch `feature/note-attributes` off `main`. Stack: frontend.
