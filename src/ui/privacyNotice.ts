// D-24: shown on every screen, because anyone who can open the store's file can read the notes. URL
// notes R-009: it also says what goes online, so the promise stays true. Recipes (2026-12-04) are
// files in ~/.commonplace and go online when run. Image sorting R-010: a screenshot's text, from
// Upload or Folder watch, goes to Claude to be classified.
export const PRIVACY_NOTICE =
  'Your notes, screenshots and tags stay on this computer, in a local DuckDB file — anyone who can open that file can read your notes. Recipes and the documents you give them stay on this computer in ~/.commonplace. Commonplace goes online only to fetch the title of a link you add, to send the text read from a screenshot (never the image), including one from Folder watch, to Claude, through your claude command, to classify it and suggest a title and tags, and when you run a recipe, including scheduled runs, which Claude Code carries out in your browser.'
