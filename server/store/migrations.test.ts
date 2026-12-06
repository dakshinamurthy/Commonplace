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
