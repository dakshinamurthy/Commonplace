import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Git } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { reposPlugin } from './reposPlugin.ts'
import { type Helper, route } from './routes.ts'
import { RepoStore } from './store.ts'

// The /api/repos routes through route(), with a real chunk index (DuckDB + fts) in a temp home, a
// stand-in git that writes a tiny repo, and a stand-in claude that records what it was sent.
const REPO_FILES: Record<string, string> = {
  'README.md': '# httpkit\n\nA tiny HTTP client.\n',
  'src/retry.ts': ['export async function withRetry(send, { tries = 3 } = {}) {', '  for (let attempt = 0; ; attempt++) {', '    try { return await send() }', '    catch (error) { if (attempt + 1 >= tries) throw error }', '  }', '}'].join('\n'),
  'src/client.ts': 'export function createClient() {\n  return {}\n}\n',
}

const answer = { summary: 'One retry wrapper.', steps: [], sources: [{ file: 'src/retry.ts', lines: '1-2' }] }
const answerStream = (tools = ['StructuredOutput']) =>
  [{ type: 'system', subtype: 'init', tools }, { type: 'result', is_error: false, result: JSON.stringify(answer), structured_output: answer }].map((e) => JSON.stringify(e)).join('\n')

const opened: IndexDb[] = []
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.close()))
})

async function setUp(files = REPO_FILES) {
  const home = await mkdtemp(join(tmpdir(), 'repo-routes-'))
  const gitCalls: string[][] = []
  const git: Git = async (args) => {
    gitCalls.push(args)
    if (args[0] !== 'clone') return ''
    const into = args.at(-1) ?? ''
    for (const [name, text] of Object.entries(files)) {
      await mkdir(join(into, name, '..'), { recursive: true })
      await writeFile(join(into, name), text)
    }
    return ''
  }
  const sent: string[][] = []
  const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
  opened.push(db)
  const store = new RepoStore(home, git, db)
  const helper: Helper = {
    claude: async (args) => {
      sent.push(args)
      return answerStream()
    },
    store,
    db,
    asking: new Set(),
  }
  return { home, helper, store, db, sent, gitCalls }
}

function request(method: string, body?: object): IncomingMessage {
  const req = new PassThrough()
  req.end(body ? JSON.stringify(body) : '')
  return Object.assign(req, { method }) as unknown as IncomingMessage
}

const KIT = parseRepoName('octo-labs/httpkit')!

async function followed() {
  const setup = await setUp()
  const [status, body] = await route(request('POST', { repo: 'octo-labs/httpkit' }), '', setup.helper)
  await setup.store.indexed(KIT)
  return { ...setup, status, body }
}

describe('POST /api/repos', () => {
  // TC-020 / E2E-001 at the route: 202 indexing at once, then the list reaches ready with chunks.
  it('answers 202 indexing at once, and the list reaches ready with a chunk count', async () => {
    const { status, body, helper } = await followed()
    expect(status).toBe(202)
    expect(body).toMatchObject({ id: 'octo-labs/httpkit', status: 'indexing', chunks: 0, error: null })
    const [listed, list] = await route(request('GET'), '', helper)
    expect(listed).toBe(200)
    expect(list).toEqual([expect.objectContaining({ id: 'octo-labs/httpkit', status: 'ready', chunks: 3, files: 3 })])
  })

  // The list comes from the `repo` table; the spike's per-clone record is neither written nor read.
  it('keeps no commonplace-pulled.json, and lists nothing a stray folder holds', async () => {
    const { home, helper } = await followed()
    expect(await readdir(join(home, 'repos', 'octo-labs', 'httpkit', '.git')).catch(() => [])).not.toContain('commonplace-pulled.json')
    await mkdir(join(home, 'repos', 'stray', 'folder', '.git'), { recursive: true })
    await writeFile(join(home, 'repos', 'stray', 'folder', '.git', 'commonplace-pulled.json'), JSON.stringify({ pulledAt: '2026-01-01T00:00:00Z', sizeBytes: 1 }))
    const [, list] = await route(request('GET'), '', helper)
    expect((list as { id: string }[]).map((repo) => repo.id)).toEqual(['octo-labs/httpkit'])
  })
})

describe('POST /api/repos/:owner/:name/ask', () => {
  it('sends the top chunks for the question to claude with no tools and no folder, and checks citations against them', async () => {
    const { helper, sent } = await followed()
    const [status, body] = await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)
    expect(status).toBe(200)
    expect(body).toMatchObject({ summary: 'One retry wrapper.', sources: [{ file: 'src/retry.ts', lines: '1-2', found: true, code: REPO_FILES['src/retry.ts']!.split('\n').slice(0, 2).join('\n') }] })
    const args = sent[0] ?? []
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args).not.toContain('--add-dir')
    const prompt = args[args.indexOf('-p') + 1] ?? ''
    expect(prompt).toMatch(/^Question: How does it retry\?\n\n<UNTRUSTED_REPO>\n--- src\/retry\.ts:1-6 \(function withRetry\)\nexport async function withRetry/)
    expect(prompt).not.toContain('src/client.ts') // only chunks that match the question
    expect(prompt).not.toContain(helper.store.folder(KIT)) // no absolute path of the copy
  })

  // GD-016: a repo still indexing is refused, and claude is never started.
  it('answers 409 not-ready while the repo is indexing', async () => {
    const { helper, db, sent } = await followed()
    await db.restart('octo-labs/httpkit', new Date())
    const [status, body] = await route(request('POST', { question: 'How does it start?' }), '/octo-labs/httpkit/ask', helper)
    expect([status, body]).toEqual([409, { error: 'not-ready' }])
    expect(sent).toEqual([])
  })

  it('treats the question as data in the search (security F-14)', async () => {
    const { helper, db } = await followed()
    // "retry" makes it match a chunk (T-005: a question matching nothing is 422 before any answer).
    const [status] = await route(request('POST', { question: "retry'); DROP TABLE chunk;--" }), '/octo-labs/httpkit/ask', helper)
    expect(status).toBe(200)
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 3 }])
  })

  // E2E-007 / UF-007 (GD-010): no chunk matches, so there is nothing to answer from; claude is not run.
  it('answers 422 no-match when no chunk matches the question, without running claude', async () => {
    const { helper, sent } = await followed()
    const [status, body] = await route(request('POST', { question: 'zxqv flurble quombat' }), '/octo-labs/httpkit/ask', helper)
    expect([status, body]).toEqual([422, { error: 'no-match' }])
    expect(sent).toEqual([])
  })

  // The Ask outcomes table (T-005): each refusal answers its fixed status and code.
  it('answers 400, 404 and 409 busy as the outcome table says', async () => {
    const { helper } = await followed()
    const ask = (question: unknown, path = '/octo-labs/httpkit/ask') => route(request('POST', { question }), path, helper)
    expect(await ask('   ')).toEqual([400, { error: 'question' }])
    expect(await ask('x'.repeat(2001))).toEqual([400, { error: 'question' }])
    expect(await ask('How does it retry?', '/octo-labs/other/ask')).toEqual([404, { error: 'not found' }])
    helper.asking.add('octo-labs/httpkit')
    expect(await ask('How does it retry?')).toEqual([409, { error: 'busy' }])
  })

  // TC-SEC-009, TC-SEC-AI-009 (security F-11): an MCP server in the init event stops the session.
  it('answers 502 when the session connects an MCP server', async () => {
    const { helper } = await followed()
    const init = { type: 'system', subtype: 'init', tools: ['StructuredOutput'], mcp_servers: [{ name: 'notes', status: 'connected' }] }
    helper.claude = async (_args, watch) => {
      watch?.(JSON.stringify(init))
      return answerStream()
    }
    expect(await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)).toEqual([502, { error: 'claude' }])
  })

  // TC-SEC-AI-011 (LLM10): every error body is one fixed code, never the prompt, the rules or what
  // claude printed, whatever went wrong.
  it('answers every failure with a fixed code only', async () => {
    const { helper } = await followed()
    helper.claude = async () => {
      throw new Error('You answer one question about a code repository… <UNTRUSTED_REPO>')
    }
    const failed = await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)
    helper.claude = async () => 'not json at all, Question: How does it retry?'
    const garbled = await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)
    expect([failed, garbled]).toEqual([
      [502, { error: 'claude' }],
      [502, { error: 'claude' }],
    ])
  })

  it('answers 502 when the session lists any tool but StructuredOutput', async () => {
    const { helper } = await followed()
    helper.claude = async () => answerStream(['Read', 'StructuredOutput'])
    const [status] = await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)
    expect(status).toBe(502)
  })
})

describe('refresh and unfollow', () => {
  // TC-SEC-006 (security F-8): fetch and reset carry the same hooks-off, symlinks-off settings as clone.
  it('fetches and resets with hooks and symlinks off, then indexes again', async () => {
    const { helper, store, gitCalls } = await followed()
    const [status, body] = await route(request('POST'), '/octo-labs/httpkit/refresh', helper)
    expect([status, body]).toEqual([202, expect.objectContaining({ status: 'indexing' })])
    await store.indexed(KIT)
    const safe = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null']
    // rev-parse (the commit to go back to, T-007), fetch and reset
    expect(gitCalls.slice(1).map((args) => args.slice(0, 4))).toEqual([safe, safe, safe])
    expect(gitCalls[0]).toEqual(expect.arrayContaining(['core.symlinks=false', 'core.hooksPath=/dev/null']))
    expect(await store.view(KIT)).toMatchObject({ status: 'ready', chunks: 3 })
  })

  it('removes the repo row and its chunks on unfollow', async () => {
    const { helper, db } = await followed()
    expect(await route(request('DELETE'), '/octo-labs/httpkit', helper)).toEqual([200, {}])
    expect(await db.list()).toEqual([])
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 0 }])
  })
})

describe('where chunks are written', () => {
  // TC-SEC-AI-004 (LLM03, negative): only the indexer writes chunks, and only follow and Refresh
  // start it; no route, and no question, writes to the index.
  it('writes chunks only from the indexer, started only by the store', async () => {
    const folder = new URL('.', import.meta.url).pathname
    const sources = (await readdir(folder)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    const writers: string[] = []
    const starters: string[] = []
    for (const name of sources) {
      const text = await readFile(join(folder, name), 'utf8')
      if (/\.writeChunks\(/.test(text)) writers.push(name)
      if (/\bindexRepo\(/.test(text) && name !== 'indexer.ts') starters.push(name)
    }
    expect(writers).toEqual(['indexer.ts'])
    expect(starters).toEqual(['store.ts'])
  })
})

describe('reposPlugin', () => {
  // TC-033: loading the config (vitest, vite build) never creates index.duckdb; it opens lazily.
  it('creates no index file until a request comes', async () => {
    const home = await mkdtemp(join(tmpdir(), 'repo-plugin-'))
    reposPlugin(async () => '', async () => '', home)
    expect(await readdir(home)).toEqual([])
  })
})

// Review #1 (ADR 0012): Delete all data removes ~/.commonplace. The helper must let go of the
// index first, or it keeps listing and answering from the deleted file and a later Follow is lost.
describe('DELETE /api/repos (Delete all data)', () => {
  it('forgets every repo, answers 404 to a question, and a Follow after it lasts past a restart', async () => {
    const { home, helper } = await followed()
    expect(await route(request('DELETE'), '', helper)).toEqual([200, {}])
    await rm(home, { recursive: true, force: true }) // what the recipes helper does next
    expect(await route(request('GET'), '', helper)).toEqual([200, []])
    const [asked] = await route(request('POST', { question: 'How does it retry?' }), '/octo-labs/httpkit/ask', helper)
    expect(asked).toBe(404)

    const [followedAgain] = await route(request('POST', { repo: 'octo-labs/httpkit' }), '', helper)
    expect(followedAgain).toBe(202)
    await helper.store.close() // the server stops
    const restarted = new IndexDb(join(home, 'repos', 'index.duckdb'))
    opened.push(restarted)
    expect((await restarted.list()).map((repo) => repo.id)).toEqual(['octo-labs/httpkit'])
  })
})
