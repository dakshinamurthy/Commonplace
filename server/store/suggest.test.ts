// Claude's title and tags for a screenshot draft: only checked answers reach the draft, with a
// title of at most 200 characters and 1 to 5 tags. Claude here is a stand-in, never a real run.
import { expect, test, vi } from 'vitest'
import type { Claude } from './claude.ts'
import { Store } from './database.ts'
import { readDraftById, saveDraft } from './draftsStore.ts'
import { readSuggestion, SUGGEST_ARGS, suggestForDraft } from './suggest.ts'

const NOW = '2026-12-04T10:00:00.000Z'
const answer = (structured: unknown) => JSON.stringify({ type: 'result', structured_output: structured })

async function storeWithDraft(ocrText: string, source: 'screenshot' | 'link' = 'screenshot'): Promise<Store> {
  const store = await Store.open(':memory:')
  await saveDraft(store, { id: 'd1', source, ocrText, urls: [], ocrStatus: 'done', suggestStatus: 'pending', capturedAt: NOW })
  return store
}

test('a checked answer fills the draft: title and cleaned tags, marked done', async () => {
  const store = await storeWithDraft('DuckDB 1.4 release notes')
  const claude = vi.fn<Claude>(async () => answer({ title: '  DuckDB 1.4 release ', tags: ['#DuckDB', 'databases', 'duckdb'] }))
  expect(await suggestForDraft(store, 'd1', claude)).toEqual({ status: 'done' })
  expect(await readDraftById(store, 'd1')).toMatchObject({ title: 'DuckDB 1.4 release', tags: ['duckdb', 'databases'], suggestStatus: 'done' })
  store.close()
})

test('Claude gets the text on stdin and no tools', async () => {
  const store = await storeWithDraft('some text')
  const claude = vi.fn<Claude>(async () => answer({ title: 'T', tags: ['t'] }))
  await suggestForDraft(store, 'd1', claude)
  expect(claude).toHaveBeenCalledWith(SUGGEST_ARGS, 'some text')
  expect(SUGGEST_ARGS).toEqual(expect.arrayContaining(['--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']))
  store.close()
})

test('a title is cut to 200 characters and tags to 5', () => {
  const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  expect(readSuggestion(answer({ title: 'x'.repeat(300), tags }))).toEqual({ title: 'x'.repeat(200), tags: ['a', 'b', 'c', 'd', 'e'] })
})

test.each([
  ['no tags', answer({ title: 'T', tags: [] })],
  ['only blank tags', answer({ title: 'T', tags: [' ', '#'] })],
  ['an empty title', answer({ title: '  ', tags: ['t'] })],
  ['not JSON', 'Sorry, I cannot help'],
  ['tags that are not a list', answer({ title: 'T', tags: 't' })],
])('an answer with %s is refused', (_, printed) => {
  expect(readSuggestion(printed)).toBeUndefined()
})

test('the answer may come as JSON text in result', () => {
  expect(readSuggestion(JSON.stringify({ result: '{"title":"T","tags":["t"]}' }))).toEqual({ title: 'T', tags: ['t'] })
})

test.each([
  ['a refused answer', async () => 'nope'],
  ['a failed run', async () => Promise.reject(new Error('claude exited with 1'))],
])('%s marks the draft failed and keeps its title empty', async (_, run) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const store = await storeWithDraft('text')
  expect(await suggestForDraft(store, 'd1', run as Claude)).toEqual({ status: 'failed' })
  expect(await readDraftById(store, 'd1')).toMatchObject({ suggestStatus: 'failed' })
  expect((await readDraftById(store, 'd1'))?.title).toBeUndefined()
  store.close()
})

test('no text, or a link draft, is not sent to Claude', async () => {
  const claude = vi.fn<Claude>()
  for (const store of [await storeWithDraft('  '), await storeWithDraft('text', 'link')]) {
    expect(await suggestForDraft(store, 'd1', claude)).toEqual({ status: 'failed' })
    store.close()
  }
  expect(claude).not.toHaveBeenCalled()
})

test('a draft that is gone is missing', async () => {
  const store = await Store.open(':memory:')
  expect(await suggestForDraft(store, 'nope', vi.fn<Claude>())).toEqual({ status: 'missing' })
  store.close()
})

test('a draft already suggested is not run again', async () => {
  const store = await storeWithDraft('text')
  const claude = vi.fn<Claude>(async () => answer({ title: 'T', tags: ['t'] }))
  await suggestForDraft(store, 'd1', claude)
  expect(await suggestForDraft(store, 'd1', claude)).toEqual({ status: 'skipped' })
  expect(claude).toHaveBeenCalledTimes(1)
  store.close()
})

test('a second call while Claude is running starts no second run', async () => {
  const store = await storeWithDraft('text')
  let finish: (printed: string) => void = () => undefined
  const claude = vi.fn<Claude>(() => new Promise((resolve) => (finish = resolve)))
  const first = suggestForDraft(store, 'd1', claude)
  await vi.waitFor(() => expect(claude).toHaveBeenCalled())
  expect(await suggestForDraft(store, 'd1', claude)).toEqual({ status: 'running' })
  finish(answer({ title: 'T', tags: ['t'] }))
  expect(await first).toEqual({ status: 'done' })
  expect(claude).toHaveBeenCalledTimes(1)
  store.close()
})

// The `category:` prefix is reserved for imported items' categories (instagram-import D-8), so a
// suggested tag can't become one: OCR text is untrusted and could steer Claude into it.
test('a suggested tag cannot claim the category: prefix', () => {
  const suggestion = readSuggestion(answer({ title: 'T', tags: ['category:evil', ' Category:Food ', 'cooking'] }))
  expect(suggestion?.tags).toEqual(['evil', 'food', 'cooking'])
})
