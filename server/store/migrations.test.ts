// TC-004 (D-3): the classification migration runs on every start and changes nothing the second time.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { Store } from './database.ts'

test('runs twice cleanly; old rows read NULL and folder_file.note_id takes NULL', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'commonplace-migrate-')), 'store.duckdb')
  const first = await Store.open(path)
  await first.transaction((tx) => tx.run("INSERT INTO draft (id, source, ocr_text, ocr_status, urls, captured_at) VALUES ('old', 'screenshot', 't', 'done', [], now())"))
  await first.transaction((tx) => tx.run("INSERT INTO note (id, title, body, source, captured_at, updated_at) VALUES ('n', 't', 'b', 'screenshot', now(), now())"))
  first.close()
  const second = await Store.open(path)
  expect(await second.transaction((tx) => tx.first("SELECT classification, prompts FROM draft WHERE id = 'old'"))).toEqual({ classification: null, prompts: null })
  expect(await second.transaction((tx) => tx.first("SELECT classification, prompts FROM note WHERE id = 'n'"))).toEqual({ classification: null, prompts: null })
  await second.transaction((tx) => tx.run("INSERT INTO folder_file VALUES ('/x.png', NULL, now())"))
  second.close()
})

// Merge of main (pdf-ingest) and image classification: a store made on this branch before 'pdf'
// joined the note CHECK is rebuilt once, and its notes keep their classification and prompts, while
// a PDF note can now be stored beside them.
test('the note rebuild for PDFs keeps a kept screenshot’s classification and prompts', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'commonplace-migrate-')), 'store.duckdb')
  const first = await Store.open(path)
  await first.transaction(async (tx) => {
    await tx.run('DROP TABLE note')
    await tx.run(`CREATE TABLE note (id VARCHAR PRIMARY KEY, title VARCHAR NOT NULL, body VARCHAR NOT NULL,
      source VARCHAR NOT NULL CHECK (source IN ('screenshot', 'link', 'markdown')), attachment_id VARCHAR,
      captured_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL, read BOOLEAN DEFAULT true,
      classification VARCHAR, prompts VARCHAR[])`)
    await tx.run("INSERT INTO note (id, title, body, source, captured_at, updated_at, classification, prompts) VALUES ('n', 't', 'b', 'screenshot', now(), now(), 'prompt-set', ['Summarise this'])")
  })
  first.close()
  const second = await Store.open(path)
  expect(await second.transaction((tx) => tx.first("SELECT classification, prompts FROM note WHERE id = 'n'"))).toEqual({ classification: 'prompt-set', prompts: ['Summarise this'] })
  await second.transaction((tx) => tx.run("INSERT INTO note (id, title, body, source, captured_at, updated_at) VALUES ('p', 't', 'b', 'pdf', now(), now())"))
  second.close()
})

// Guard for every future column: a store old enough to be rebuilt must end with exactly the note
// columns a fresh store has. A column added by ALTER but missing from REBUILD_NOTE would be dropped
// with its data, which only a careful read caught during the pdf-ingest merge.
const NOTE_COLUMNS = `SELECT column_name, data_type, is_nullable FROM duckdb_columns()
  WHERE table_name = 'note' ORDER BY column_index`

test('the note rebuild keeps every column a fresh store has', async () => {
  const fresh = await Store.open(join(mkdtempSync(join(tmpdir(), 'commonplace-migrate-')), 'store.duckdb'))
  const expected = await fresh.transaction((tx) => tx.rows(NOTE_COLUMNS))
  fresh.close()

  const path = join(mkdtempSync(join(tmpdir(), 'commonplace-migrate-')), 'store.duckdb')
  const old = await Store.open(path)
  await old.transaction(async (tx) => {
    await tx.run('DROP TABLE note')
    await tx.run(`CREATE TABLE note (id VARCHAR PRIMARY KEY, title VARCHAR NOT NULL, body VARCHAR NOT NULL,
      source VARCHAR NOT NULL CHECK (source IN ('screenshot', 'link', 'markdown')), attachment_id VARCHAR,
      captured_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL)`)
  })
  old.close()
  const rebuilt = await Store.open(path)
  expect(await rebuilt.transaction((tx) => tx.rows(NOTE_COLUMNS))).toEqual(expected)
  rebuilt.close()
})
