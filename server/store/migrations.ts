import type { DuckDBConnection } from '@duckdb/node-api'

// Stores made before folder watch allow only 'screenshot' and 'link' notes, and stores made before
// PDF ingest no 'pdf' notes. DuckDB cannot change a CHECK constraint in place, so the note table is
// rebuilt once with the same columns and rows.
// Edges point at note ids, not at the table, so they need no change (schema.ts has no foreign keys).
// The rebuild carries image classification's columns, which database.ts adds before it runs, so a
// store that already classified notes keeps them (merge of main into image classification).
const NEEDS_REBUILD = `SELECT 1 FROM duckdb_constraints()
  WHERE table_name = 'note' AND constraint_type = 'CHECK' AND constraint_text NOT LIKE '%pdf%'`

const REBUILD_NOTE = `
CREATE TABLE note_rebuilt (
  id VARCHAR PRIMARY KEY,
  title VARCHAR NOT NULL,
  body VARCHAR NOT NULL,
  source VARCHAR NOT NULL CHECK (source IN ('screenshot', 'link', 'markdown', 'pdf')),
  attachment_id VARCHAR,
  captured_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  read BOOLEAN DEFAULT true,
  classification VARCHAR,
  prompts VARCHAR[]
);
INSERT INTO note_rebuilt SELECT id, title, body, source, attachment_id, captured_at, updated_at, read, classification, prompts FROM note;
DROP TABLE note;
ALTER TABLE note_rebuilt RENAME TO note;`

// All or nothing: a failure rolls back and is raised, so the store does not start half rebuilt.
export async function allowEveryNoteSource(connection: DuckDBConnection): Promise<void> {
  const reader = await connection.runAndReadAll(NEEDS_REBUILD)
  if (reader.getRows().length === 0) return
  await connection.run('BEGIN')
  try {
    await connection.run(REBUILD_NOTE)
    await connection.run('COMMIT')
  } catch (failure) {
    await connection.run('ROLLBACK')
    throw failure
  }
}

// A watched file that was ignored or discarded is still remembered, with no note (D-5, D-17), so
// `folder_file.note_id` takes NULL. DuckDB has no ALTER ... IF, so the column's own flag guards it.
const NOTE_ID_REQUIRED = `SELECT 1 FROM duckdb_columns()
  WHERE table_name = 'folder_file' AND column_name = 'note_id' AND NOT is_nullable`

export async function allowFolderFileWithoutNote(connection: DuckDBConnection): Promise<void> {
  const reader = await connection.runAndReadAll(NOTE_ID_REQUIRED)
  if (reader.getRows().length === 0) return
  await connection.run('ALTER TABLE folder_file ALTER COLUMN note_id DROP NOT NULL')
}
