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
