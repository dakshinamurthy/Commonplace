// The Commonplace store: notes, the URLs they point at and the links between them, as a graph in
// DuckDB. Nodes are `note`, `url` and `tag`; edges are `note_link`, `note_url` and `note_tag`.
// Backlinks are read from `note_link`, never stored twice (D-10).
//
// No FOREIGN KEY clauses: DuckDB refuses to delete a parent row in the same transaction that
// deleted its children, so deleting a note with its links would fail. The store functions keep
// the edges consistent instead, each change in one transaction.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS note (
  id VARCHAR PRIMARY KEY,
  title VARCHAR NOT NULL,
  body VARCHAR NOT NULL,
  source VARCHAR NOT NULL CHECK (source IN ('screenshot', 'link', 'markdown', 'pdf')),
  attachment_id VARCHAR,
  captured_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS url (
  href VARCHAR PRIMARY KEY,
  host VARCHAR NOT NULL
);
CREATE TABLE IF NOT EXISTS tag (name VARCHAR PRIMARY KEY);
CREATE TABLE IF NOT EXISTS note_url (
  note_id VARCHAR NOT NULL,
  href VARCHAR NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (note_id, href)
);
CREATE TABLE IF NOT EXISTS note_tag (
  note_id VARCHAR NOT NULL,
  tag VARCHAR NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (note_id, tag)
);
CREATE TABLE IF NOT EXISTS note_link (
  from_id VARCHAR NOT NULL,
  to_id VARCHAR NOT NULL,
  reason VARCHAR NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE TABLE IF NOT EXISTS draft (
  id VARCHAR PRIMARY KEY,
  source VARCHAR NOT NULL,
  attachment_id VARCHAR,
  title VARCHAR,
  fetch_status VARCHAR,
  ocr_text VARCHAR NOT NULL,
  ocr_status VARCHAR NOT NULL,
  urls VARCHAR[] NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS attachment (
  id VARCHAR PRIMARY KEY,
  mime VARCHAR NOT NULL,
  data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key VARCHAR PRIMARY KEY, value VARCHAR NOT NULL);
-- Read and unread (read-unread spike). Rows that existed before the column start read, so old
-- notes do not suddenly look new (DoD-6); every write after this names the flag itself. (DuckDB
-- cannot add a NOT NULL column with IF NOT EXISTS, so the writes are what keep it set.)
ALTER TABLE note ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT true;
ALTER TABLE draft ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT true;
-- Folder watch: every file already read from the user's folder, so a Sync never reads it twice.
CREATE TABLE IF NOT EXISTS folder_file (path VARCHAR PRIMARY KEY, note_id VARCHAR NOT NULL, read_at TIMESTAMPTZ NOT NULL);
-- Claude's suggestion for a screenshot draft: a title and 1 to 5 tags from its OCR text.
ALTER TABLE draft ADD COLUMN IF NOT EXISTS tags VARCHAR[];
ALTER TABLE draft ADD COLUMN IF NOT EXISTS suggest_status VARCHAR; -- unused since classification replaced it (D-20)
-- Image classification (D-3): waiting, classifying, content, recipe, prompt-set or not-classified,
-- written only by the store's queue; NULL on rows from before. Keep copies it to the note.
ALTER TABLE draft ADD COLUMN IF NOT EXISTS classification VARCHAR;
ALTER TABLE draft ADD COLUMN IF NOT EXISTS prompts VARCHAR[];
-- A PDF note's conversion (pdf-ingest spike): converting, then done with its parts as JSON, or
-- notext (a scan) or failed. The note row holds the title and the parts' text, for search.
CREATE TABLE IF NOT EXISTS pdf_document (
  note_id VARCHAR PRIMARY KEY,
  file_name VARCHAR NOT NULL,
  status VARCHAR NOT NULL CHECK (status IN ('converting', 'done', 'notext', 'failed')),
  pages INTEGER,
  parts VARCHAR
);
-- Courses and decks made from the collection (ask-collection spike), the Library. server/learn/learnStore.ts
CREATE TABLE IF NOT EXISTS learning (
  id VARCHAR PRIMARY KEY,
  kind VARCHAR NOT NULL CHECK (kind IN ('course', 'deck')),
  topic VARCHAR NOT NULL,
  title VARCHAR NOT NULL,
  level VARCHAR NOT NULL CHECK (level IN ('beginner', 'intermediate', 'advanced')),
  state VARCHAR NOT NULL CHECK (state IN ('generating', 'ready', 'failed')),
  failure VARCHAR,
  status VARCHAR NOT NULL CHECK (status IN ('to start', 'in progress', 'completed')),
  content VARCHAR,
  note_ids VARCHAR NOT NULL DEFAULT '[]',
  tags VARCHAR NOT NULL DEFAULT '[]',
  done VARCHAR NOT NULL DEFAULT '[]',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL
);
`

// The note's classification columns, added before migrations.ts may rebuild the note table, which
// copies them across.
export const NOTE_CLASSIFICATION = `
ALTER TABLE note ADD COLUMN IF NOT EXISTS classification VARCHAR;
ALTER TABLE note ADD COLUMN IF NOT EXISTS prompts VARCHAR[];
`

// Every data table, children first, for Delete all. `meta` and `folder_file` are left out on
// purpose: they record what was already imported or read, and losing them would bring deleted
// notes back from the browser or the folder.
export const TABLES = ['note_link', 'note_url', 'note_tag', 'pdf_document', 'note', 'url', 'tag', 'draft', 'attachment', 'learning']

// ISO-8601 in UTC with milliseconds, the form the app has always stored (`new Date().toISOString()`).
export function isoOf(column: string): string {
  return `strftime(${column} AT TIME ZONE 'UTC', '%Y-%m-%dT%H:%M:%S.%gZ')`
}
