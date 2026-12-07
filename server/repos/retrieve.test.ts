import { mkdtemp } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { askPrompt } from './ask.ts'
import { type Chunk, IndexDb, type NewChunk } from './indexDb.ts'
import { MAX_CHARS, MAX_CHUNKS, questionStems, retrieve, withinBudget } from './retrieve.ts'

const opened: IndexDb[] = []
async function newDb(): Promise<IndexDb> {
  const db = new IndexDb(join(await mkdtemp(join(tmpdir(), 'repo-retrieve-')), 'repos', 'index.duckdb'))
  opened.push(db)
  return db
}
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.close()))
})

const PULLED = new Date('2026-12-05T10:00:00.000Z')
const fn = (file: string, symbol: string, text: string, calls: string[] = []): NewChunk => ({ file, startLine: 1, endLine: 1, kind: 'function', symbol, language: 'typescript', text, calls })
const lines = (file: string, text: string): NewChunk => ({ file, startLine: 1, endLine: 1, kind: 'lines', symbol: null, language: 'text', text, calls: [] })
const given = (text: string, id = 1): Chunk => ({ id, file: 'a.ts', startLine: 1, endLine: 1, kind: 'lines', symbol: null, language: 'text', text })

async function repo(db: IndexDb, id: string, chunks: NewChunk[]): Promise<void> {
  const generation = (await db.claim(id, PULLED))!
  await db.writeChunks({ id, generation }, chunks.length, chunks)
}

describe('retrieve', () => {
  // TC-028 / GD-009 / design D-7: the top chunks first, then this repo's definitions of what they call.
  it('adds the chunks defining the names the top chunks call, from this repo only', async () => {
    const db = await newDb()
    const here = [fn('src/retry.ts', 'withRetry', 'function withRetry() { retry; sleepFor(); backoff() }', ['sleepFor', 'backoff']), fn('src/sleep.ts', 'sleepFor', 'function sleepFor() {}'), fn('src/backoff.ts', 'backoff', 'function backoff() {}')]
    await repo(db, 'a/one', here)
    await repo(db, 'b/two', [fn('b/sleep.ts', 'sleepFor', 'function sleepFor() { other repo }')])
    const found = await retrieve(db, 'a/one', 'retry')
    // Names one chunk calls come alphabetically.
    expect(found.map((c) => c.file)).toEqual(['src/retry.ts', 'src/backoff.ts', 'src/sleep.ts'])
  })

  // T-005 eval gap (GD-024): `self.send` in sessions.py means Session.send, not one of the adapters'
  // `send` methods defined earlier in the index, so a definition in a calling chunk's file comes first.
  it('takes a called name from the calling file before other files', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      fn('src/adapters.py', 'send', 'def send(self): adapter base'),
      fn('src/adapters.py', 'send', 'def send(self): http adapter'),
      fn('src/sessions.py', 'request', 'def request(self): prepare; self.send(prep)', ['send']),
      fn('src/sessions.py', 'send', 'def send(self): session picks adapter'),
    ])
    const found = await retrieve(db, 'a/one', 'prepare')
    expect(found.map((c) => c.text)).toContain('def send(self): session picks adapter')
  })

  // T-005 eval gap (GD-022): create → #run → #fetch → timeout. The hop follows calls a few levels
  // deep, so a trace isn't missing the middle of the chain.
  it('follows calls more than one level deep', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      fn('src/ky.ts', 'create', 'static create() { prepare; this.#run() }', ['#run']),
      fn('src/ky.ts', '#run', 'async #run() { this.#fetch() }', ['#fetch']),
      fn('src/ky.ts', '#fetch', 'async #fetch() { timeout() }', ['timeout']),
      fn('src/timeout.ts', 'timeout', 'function timeout() { reject }'),
    ])
    const found = await retrieve(db, 'a/one', 'prepare')
    expect(found.map((c) => c.symbol)).toEqual(['create', '#run', '#fetch', 'timeout'])
  })

  // C-6 gap (GD-022): `#run` was reached on the second level, then the first level's many leaf
  // helpers filled the 24 chunks and `#retry` on the third level was cut. A chain that leads to the
  // question's words comes before helpers that don't.
  it('keeps a three-level call chain when the first level alone would fill the budget', async () => {
    const db = await newDb()
    const helpers = Array.from({ length: 30 }, (_, i) => `h${String(i).padStart(2, '0')}`)
    await repo(db, 'a/one', [
      fn('src/ky.ts', 'create', 'static create() { prepare; this.#run() }', ['#run', ...helpers]),
      fn('src/ky.ts', '#run', 'async #run() { this.#fetch() }', ['#fetch']),
      fn('src/ky.ts', '#fetch', 'async #fetch() { this.#retry() }', ['#retry']),
      fn('src/ky.ts', '#retry', 'async #retry() { wait }', ['delayWait']),
      fn('src/delay.ts', 'delayWait', 'function delayWait() { the timeout fires }'),
      ...helpers.map((name) => fn('src/helpers.ts', name, `function ${name}() {}`)),
    ])
    const found = await retrieve(db, 'a/one', 'prepare timeout')
    expect(found).toHaveLength(MAX_CHUNKS)
    expect(found.map((c) => c.symbol)).toEqual(expect.arrayContaining(['create', '#run', '#fetch', '#retry', 'delayWait']))
  })

  // Run 2026-12-06T09-58Z-c762f1, GD-022: `#fetch` was kept but `#retry`, the link between `#run`
  // and it, holds no question word and was cut. A kept definition brings the link that calls it.
  it('keeps the link that calls a kept definition, even when the link holds no question word', async () => {
    const db = await newDb()
    const helpers = Array.from({ length: 30 }, (_, i) => `h${String(i).padStart(2, '0')}`)
    await repo(db, 'a/one', [
      fn('src/ky.ts', 'create', 'static create() { prepare; this.#run() }', [...helpers, '#run']),
      fn('src/ky.ts', '#run', 'async #run() { this.#retry() }', ['#retry']),
      fn('src/ky.ts', '#retry', 'async #retry() { this.#fetch() }', ['#fetch']),
      fn('src/ky.ts', '#fetch', 'async #fetch() { timeoutMs; requestId }'),
      ...helpers.map((name) => fn('src/helpers.ts', name, `function ${name}() { timeoutMs }`)),
    ])
    const symbols = (await retrieve(db, 'a/one', 'prepare timeout request')).map((c) => c.symbol)
    expect(symbols).toEqual(expect.arrayContaining(['#run', '#retry', '#fetch']))
    expect(symbols.indexOf('#retry')).toBeLessThan(symbols.indexOf('#fetch'))
  })

  // A chain is followed from each top chunk in rank order, so a lower top chunk's callees still come.
  it('follows the chain of every top chunk, best ranked first', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      fn('src/a.ts', 'first', 'function first() { prepare prepare; second() }', ['second']),
      fn('src/a.ts', 'second', 'function second() {}'),
      fn('src/b.ts', 'other', 'function other() { prepare; third() }', ['third']),
      fn('src/b.ts', 'third', 'function third() {}'),
    ])
    const found = await retrieve(db, 'a/one', 'prepare')
    expect(found.map((c) => c.symbol)).toEqual(['first', 'other', 'second', 'third'])
  })

  // Carried from T-003 / GD-001: source code ranks above readme, type and test chunks.
  it('ranks source definitions above tests, docs and type files', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      lines('test/retry.ts', 'retry retry retry test'),
      { ...lines('readme.md', 'retry retry retry'), kind: 'section', symbol: 'Retry', language: 'markdown' },
      lines('source/types/options.ts', 'retry retry retry options'),
      fn('source/core/Ky.ts', 'retryFromError', 'async retryFromError() { retry }'),
    ])
    const found = await retrieve(db, 'a/one', 'How does it handle retries?')
    expect(found[0]?.file).toBe('source/core/Ky.ts')
  })

  // TC-SEC-AI-005 / GD-018: never more than 24 chunks or 60,000 characters.
  it('stops at 24 chunks', () => {
    expect(withinBudget(Array.from({ length: 40 }, (_, i) => given('x', i)))).toHaveLength(MAX_CHUNKS)
  })

  it('stops at 60,000 characters, cutting on a code-point boundary', () => {
    const kept = withinBudget([given('a'.repeat(MAX_CHARS - 1) + '😀tail', 1), given('never', 2)])
    expect(kept).toHaveLength(1)
    expect(kept[0]?.text).toBe('a'.repeat(MAX_CHARS - 1))
    expect(kept.reduce((sum, c) => sum + c.text.length, 0)).toBeLessThanOrEqual(MAX_CHARS)
  })

  // TC-SEC-AI-007 / GD-009: the prompt has no absolute home path, no environment value, no other repo.
  it('builds a prompt with no home path, environment value or other repo’s chunk', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [fn('src/a.ts', 'go', 'function go() { retry }')])
    await repo(db, 'b/two', [fn('src/b.ts', 'go', 'function go() { retry secret-b }')])
    const prompt = askPrompt('retry', await retrieve(db, 'a/one', 'retry'))
    expect(prompt).not.toContain(homedir())
    expect(prompt).not.toContain('secret-b')
    for (const value of [process.env.HOME, process.env.PATH].filter(Boolean)) expect(prompt).not.toContain(value)
  })
})

describe('questionStems', () => {
  it('cuts plurals before stemming and drops question words', () => {
    expect(questionStems('How does this repo handle retries when a request times out?')).toEqual(['retr', 'reque', 'time'])
  })
})

describe('retrieve by symbol', () => {
  // GD-001: BM25 can't split `#retryFromError`, so a definition named for a question word joins the pool.
  it('brings in a definition whose symbol holds a question word', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [lines('notes.txt', 'retries happen here'), fn('src/ky.ts', '#retryFromError', 'async #retryFromError() { wait() }')])
    const found = await retrieve(db, 'a/one', 'How does it handle retries?')
    expect(found[0]?.symbol).toBe('#retryFromError')
  })
})

describe('retrieve with what chosen chunks lean on', () => {
  // C-5 gap (GD-001, run 2026-12-06T08-47Z-e23a05): normalizeRetryOptions was given but the
  // `defaultRetryOptions` object it spreads, a lines chunk above it, was not.
  it('adds a constant defined in a chosen chunk’s file and named in its text', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      lines('src/normalize.ts', 'const defaultRetryOptions = { limit: 2 }\nconst unused = 1'),
      fn('src/normalize.ts', 'normalizeRetryOptions', 'const normalizeRetryOptions = () => ({ ...defaultRetryOptions })'),
      lines('src/other.ts', 'const defaultRetryOptions = { limit: 9 }'),
    ])
    const found = await retrieve(db, 'a/one', 'How are retry options normalized?')
    expect(found.map((c) => c.text)).toEqual(['const normalizeRetryOptions = () => ({ ...defaultRetryOptions })', 'const defaultRetryOptions = { limit: 2 }\nconst unused = 1'])
  })

  it('adds an upper-case Python constant the chosen chunk names', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      { ...lines('src/models.py', 'REDIRECT_STATI = (301, 302)'), language: 'python' },
      { ...fn('src/models.py', 'is_redirect', 'def is_redirect(self): follow when self.status in REDIRECT_STATI'), language: 'python' },
    ])
    const found = await retrieve(db, 'a/one', 'When is a redirect followed?')
    expect(found.map((c) => c.text)).toContain('REDIRECT_STATI = (301, 302)')
  })

  it('leaves out a constant not named for a question word, to keep the budget for definitions', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [lines('src/ky.ts', 'const startTime = 0'), fn('src/ky.ts', 'retryLater', 'function retryLater() { retry; wait(startTime) }')])
    const found = await retrieve(db, 'a/one', 'How does it retry?')
    expect(found.map((c) => c.symbol)).toEqual(['retryLater'])
  })

  // C-5 gap (GD-025): "Which Python versions…" got help.py and sessions.py, never pyproject.toml.
  it('adds packaging files when the question is about versions, install or dependencies', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [
      fn('src/help.py', 'python_version', 'def python_version(): platform python version'),
      lines('pyproject.toml', 'classifiers = ["3.10"]'),
    ])
    const found = await retrieve(db, 'a/one', 'Which Python versions does it support?')
    expect(found.map((c) => c.file)).toContain('pyproject.toml')
  })

  it('leaves packaging files out of other questions', async () => {
    const db = await newDb()
    await repo(db, 'a/one', [fn('src/help.py', 'python_version', 'def python_version(): platform'), lines('pyproject.toml', 'classifiers = ["3.10"]')])
    const found = await retrieve(db, 'a/one', 'How is the platform reported?')
    expect(found.map((c) => c.file)).not.toContain('pyproject.toml')
  })
})

const section = (file: string, text: string): NewChunk => ({ file, startLine: 1, endLine: 1, kind: 'section', symbol: null, language: 'markdown', text, calls: [] })

describe('retrieve for a broad question', () => {
  // A docs repo (mattpocock/dictionary-of-ai-coding, 2026-12-07): no calls to follow, so the top 8
  // were all a broad question got, and the answer named 3 terms of a whole dictionary.
  it('fills the budget with more matching chunks, a new file before a second chunk of one', async () => {
    const db = await newDb()
    const terms = Array.from({ length: 14 }, (_, n) => section(`dictionary/Term${n}.md`, `Term ${n} is a key idea in AI coding.`))
    await repo(db, 'a/one', [...terms, section('README.md', 'AI coding terms, AI coding glossary, AI coding again')])
    const found = await retrieve(db, 'a/one', 'What are the key aspects of AI coding')
    expect(new Set(found.map((c) => c.file)).size).toBe(15)
  })
})

describe('retrieve for a code question', () => {
  // Eval run 2026-12-07T08-01Z-8e6d6c: extra matches on code questions made traces noisier.
  it('adds no extra matches when the top chunks hold a code definition', async () => {
    const db = await newDb()
    const notes = Array.from({ length: 12 }, (_, n) => section(`docs/n${n}.md`, `retry note ${n}`))
    await repo(db, 'a/one', [fn('src/retry.ts', 'withRetry', 'function withRetry() { retry retry retry }'), ...notes])
    const found = await retrieve(db, 'a/one', 'retry')
    expect(found).toHaveLength(8)
  })
})
