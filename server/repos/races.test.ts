import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Git } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { Limit } from './limit.ts'
import { type Helper, route } from './routes.ts'
import { RepoStore } from './store.ts'

// T-006 / security F-5: claiming, Refresh and Unfollow while a job runs, the global limits and
// shutdown, through route() with a real chunk index and a stand-in git the test can hold open.
const answer = { summary: 'One retry wrapper.', steps: [], sources: [] }
const answerStream = [{ type: 'system', subtype: 'init', tools: ['StructuredOutput'] }, { type: 'result', is_error: false, result: JSON.stringify(answer), structured_output: answer }].map((e) => JSON.stringify(e)).join('\n')

// Enough files that indexing takes a moment, so a request can land while it runs.
const MANY_FILES = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`src/m${i}.ts`, `export function retry${i}() {\n  return send${i}()\n}\n`]))

const stores: RepoStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

function gate() {
  let open = () => {}
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { open, opened }
}

async function setUp() {
  const home = await mkdtemp(join(tmpdir(), 'repo-races-'))
  const gitCalls: string[][] = []
  let hold: Promise<void> | undefined // when set, git waits on it before doing anything
  const git: Git = async (args) => {
    gitCalls.push(args)
    if (hold) await hold
    if (args[0] !== 'clone') return ''
    for (const [name, text] of Object.entries(MANY_FILES)) {
      await mkdir(join(args.at(-1) ?? '', name, '..'), { recursive: true })
      await writeFile(join(args.at(-1) ?? '', name), text)
    }
    return ''
  }
  const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
  const store = new RepoStore(home, git, db)
  stores.push(store)
  const helper: Helper = { claude: async () => answerStream, store, db, asking: new Set() }
  return { home, helper, store, db, gitCalls, holdGit: (until: Promise<void> | undefined) => (hold = until) }
}

function request(method: string, body?: object): IncomingMessage {
  const req = new PassThrough()
  req.end(body ? JSON.stringify(body) : '')
  return Object.assign(req, { method }) as unknown as IncomingMessage
}

const A = parseRepoName('octo-labs/alpha')!
const B = parseRepoName('octo-labs/beta')!
const follow = (helper: Helper, repo: string) => route(request('POST', { repo }), '', helper)

describe('claiming a repo (F-5)', () => {
  // TC-032: the claim is an atomic insert, so two Follows at once give one 202 and one 409.
  it('answers one 202 and one 409 to two Follows at once', async () => {
    const { helper, store } = await setUp()
    const answers = await Promise.all([follow(helper, 'octo-labs/alpha'), follow(helper, 'octo-labs/alpha')])
    expect(answers.map(([status]) => status).sort()).toEqual([202, 409])
    await store.indexed(A)
    expect(await store.view(A)).toMatchObject({ status: 'ready' })
  })

  it('lets the name go again when the clone fails', async () => {
    const { helper, db } = await setUp()
    helper.store = new RepoStore(await mkdtemp(join(tmpdir(), 'repo-races-')), async () => Promise.reject(new Error('boom')), db)
    stores.push(helper.store)
    await expect(follow(helper, 'octo-labs/alpha')).rejects.toThrow('boom')
    expect(await db.list()).toEqual([])
  })
})

describe('Refresh while indexing', () => {
  // TC-022: Refresh sets indexing before git runs; a second Refresh is 409 indexing and runs no git.
  it('marks the repo indexing before git, and refuses a Refresh while indexing without calling git', async () => {
    const { helper, store, gitCalls, holdGit } = await setUp()
    await follow(helper, 'octo-labs/alpha')
    await store.indexed(A)
    const fetching = gate()
    holdGit(fetching.opened)
    const first = route(request('POST'), '/octo-labs/alpha/refresh', helper)
    await expect.poll(() => gitCalls.length).toBe(2) // the fetch has started and is held
    expect(await store.view(A)).toMatchObject({ status: 'indexing' })
    expect(await route(request('POST'), '/octo-labs/alpha/refresh', helper)).toEqual([409, expect.objectContaining({ error: 'indexing' })])
    expect(gitCalls).toHaveLength(2)
    fetching.open()
    expect((await first)[0]).toBe(202)
    await store.indexed(A)
    expect(await store.view(A)).toMatchObject({ status: 'ready' })
  })

  // TC-022: a failed repo re-indexes on Refresh.
  it('re-indexes a failed repo', async () => {
    const { helper, store, db } = await setUp()
    await follow(helper, 'octo-labs/alpha')
    await store.indexed(A)
    await db.read("UPDATE repo SET status = 'failed', error = 'failed' WHERE id = 'octo-labs/alpha'")
    expect((await route(request('POST'), '/octo-labs/alpha/refresh', helper))[0]).toBe(202)
    await store.indexed(A)
    expect(await store.view(A)).toMatchObject({ status: 'ready', error: null })
  })

  it('puts the repo back as it was when the fetch fails', async () => {
    const { helper, store, holdGit } = await setUp()
    await follow(helper, 'octo-labs/alpha')
    await store.indexed(A)
    const offline = Promise.reject(new Error('offline'))
    offline.catch(() => {}) // git's caller sees it; this keeps the test's own copy handled
    holdGit(offline)
    await expect(route(request('POST'), '/octo-labs/alpha/refresh', helper)).rejects.toThrow('offline')
    expect(await store.view(A)).toMatchObject({ status: 'ready', chunks: 300 })
  })
})

describe('Unfollow while indexing', () => {
  // TC-SEC-004 / TC-032: Unfollow aborts the job and waits for it; no row, chunk or folder is left.
  it('aborts the index job, then leaves no rows and no folder', async () => {
    const { helper, store, db } = await setUp()
    expect((await follow(helper, 'octo-labs/alpha'))[0]).toBe(202)
    expect(await store.view(A)).toMatchObject({ status: 'indexing' })
    expect(await route(request('DELETE'), '/octo-labs/alpha', helper)).toEqual([200, {}])
    await store.indexed(A)
    expect(await db.list()).toEqual([])
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 0 }])
    expect(await readdir(join(store.folder(A), '..'))).toEqual([])
  })

  // The indexer's last write checks the row and the generation, so a stale job writes nothing.
  it('drops the chunks of a job whose repo was removed', async () => {
    const { db } = await setUp()
    const generation = (await db.claim('octo/kit', new Date()))!
    await db.remove('octo/kit')
    expect(await db.writeChunks({ id: 'octo/kit', generation }, 1, [{ file: 'a.ts', startLine: 1, endLine: 1, kind: 'lines', symbol: null, language: 'text', text: 'x', calls: [] }])).toBe(false)
    expect(await db.read('SELECT count(*)::INTEGER AS n FROM chunk')).toEqual([{ n: 0 }])
  })

  it('answers 404 to Unfollow, Refresh and Ask of a repo not followed (TC-023)', async () => {
    const { helper } = await setUp()
    expect(await route(request('DELETE'), '/octo-labs/alpha', helper)).toEqual([404, { error: 'not found' }])
    expect((await route(request('POST'), '/octo-labs/alpha/refresh', helper))[0]).toBe(404)
    expect((await route(request('POST', { question: 'How?' }), '/octo-labs/alpha/ask', helper))[0]).toBe(404)
  })
})

describe('global limits', () => {
  it('runs at most the limit at once', async () => {
    const limit = new Limit(2)
    let running = 0
    let most = 0
    const work = async () => {
      running++
      most = Math.max(most, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running--
    }
    await Promise.all(Array.from({ length: 6 }, () => limit.run(work)))
    expect(most).toBe(2)
  })

  // TC-034: asking repo B while repo A re-indexes still answers.
  it('answers a question about B while A is re-indexing', async () => {
    const { helper, store, holdGit } = await setUp()
    await follow(helper, 'octo-labs/alpha')
    await follow(helper, 'octo-labs/beta')
    await Promise.all([store.indexed(A), store.indexed(B)])
    const fetching = gate()
    holdGit(fetching.opened)
    const refreshing = route(request('POST'), '/octo-labs/alpha/refresh', helper)
    await expect.poll(async () => (await store.view(A))?.status).toBe('indexing')
    const [status] = await route(request('POST', { question: 'How does retry0 work?' }), '/octo-labs/beta/ask', helper)
    expect(status).toBe(200)
    fetching.open()
    await refreshing
  })
})

describe('shutdown', () => {
  it('aborts running jobs and closes the index', async () => {
    const { helper, store, db } = await setUp()
    await follow(helper, 'octo-labs/alpha')
    await store.close()
    stores.splice(stores.indexOf(store), 1)
    // A closed index opens again on the next use, so the row the aborted job left is still readable.
    expect(await db.get('octo-labs/alpha')).not.toMatchObject({ status: 'ready' })
    await db.close()
  })
})
