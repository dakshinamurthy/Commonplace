import type { IncomingMessage } from 'node:http'
import { parseRepoName, type RepoName } from '../../src/repos/repoName.ts'
import { type Claude, watchStepTools } from '../recipes/claude.ts'
import { askArgs, SESSION_TOOLS } from './ask.ts'
import { IndexBusy, type IndexDb } from './indexDb.ts'
import { readRepoReply } from './reply.ts'
import { retrieve } from './retrieve.ts'
import { FollowRefused, type RepoStore } from './store.ts'

// The /api/repos routes, behind reposPlugin's same-origin check. Each answers a status and a JSON
// body; the plugin sends it.
export type Answer = [number, object]
export interface Helper {
  claude: Claude
  store: RepoStore
  db: IndexDb // the chunk index the store writes and questions read
  asking: Set<string> // repos with a question going, one at a time each
}

const MAX_BODY = 16 * 1024
const MAX_QUESTION = 2000
const REPO_PATH = /^\/([^/]+)\/([^/]+)(?:\/(refresh|ask))?$/

// Another Commonplace holding the index file gets a fixed code the tab says in words (design D-16).
export async function route(req: IncomingMessage, path: string, helper: Helper): Promise<Answer> {
  try {
    return await routed(req, path, helper)
  } catch (error) {
    if (error instanceof IndexBusy) return [503, { error: 'index-busy' }]
    throw error
  }
}

async function routed(req: IncomingMessage, path: string, helper: Helper): Promise<Answer> {
  if (path === '' || path === '/') return reposRoute(req, helper.store)
  const [, owner = '', name = '', action] = path.match(REPO_PATH) ?? []
  const repo = parseRepoName(`${owner}/${name}`)
  return repo ? repoRoute(req, repo, action, helper) : [404, { error: 'not found' }]
}

// /:owner/:name (DELETE: unfollow), /:owner/:name/refresh and /:owner/:name/ask.
async function repoRoute(req: IncomingMessage, repo: RepoName, action: string | undefined, helper: Helper): Promise<Answer> {
  const key = `${req.method} ${action ?? ''}`
  if (key === 'POST refresh') return refresh(repo, helper.store)
  if (key === 'POST ask') return ask(repo, await readJson(req), helper)
  if (key === 'DELETE ') return (await helper.store.unfollow(repo)) ? [200, {}] : [404, { error: 'not found' }]
  return [405, { error: 'method' }]
}

async function reposRoute(req: IncomingMessage, store: RepoStore): Promise<Answer> {
  if (req.method === 'GET') return [200, await store.list()]
  if (req.method === 'DELETE') return store.deleteAll().then(() => [200, {}]) // Delete all data
  if (req.method !== 'POST') return [405, { error: 'method' }]
  const body = await readJson(req)
  const repo = typeof body.repo === 'string' ? parseRepoName(body.repo) : undefined
  if (!repo) return [400, { error: 'name' }]
  return refused(() => store.follow(repo), 202) // indexing goes on after the answer (design D-8)
}

async function refresh(repo: RepoName, store: RepoStore): Promise<Answer> {
  return refused(async () => (await store.refresh(repo)) ?? Promise.reject(new FollowRefused('not-found')), 202)
}

// A refused follow or refresh answers what went wrong, so the app can say it in words.
async function refused(work: () => Promise<object>, status: number): Promise<Answer> {
  try {
    return [status, await work()]
  } catch (error) {
    if (!(error instanceof FollowRefused)) throw error
    const code = { already: 409, indexing: 409, 'not-found': 404, 'too-big': 413, 'too-many-files': 413, offline: 502, 'git-old': 503 }[error.problem]
    return [code, { error: error.problem, sizeBytes: error.sizeBytes }]
  }
}

// A question is answered only once the repo is indexed (GD-016), from the chunks retrieval picks.
// Every refusal is a fixed code (TC-SEC-AI-011): no prompt or claude output ever goes back.
async function ask(repo: RepoName, body: Record<string, unknown>, { claude, store, db, asking }: Helper): Promise<Answer> {
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question || question.length > MAX_QUESTION) return [400, { error: 'question' }]
  const view = await store.view(repo)
  if (!view) return [404, { error: 'not found' }]
  if (view.status !== 'ready') return [409, { error: 'not-ready' }]
  if (asking.has(view.id)) return [409, { error: 'busy' }]
  const chunks = await retrieve(db, view.id, question)
  if (chunks.length === 0) return [422, { error: 'no-match' }] // nothing to answer from, so Claude isn't run (design D-10)
  asking.add(view.id)
  try {
    const printed = await store.runs.run(() => claude(askArgs(question, chunks), watchStepTools(SESSION_TOOLS)))
    return [200, readRepoReply(printed, chunks)]
  } catch (error) {
    console.error('A repo question failed.', error instanceof Error ? error.name : '')
    return [502, { error: 'claude' }]
  } finally {
    asking.delete(view.id)
  }
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      body += chunk
      if (body.length > MAX_BODY) req.destroy(new Error('body too large'))
    })
    req.on('error', reject)
    req.on('end', () => {
      try {
        const value: unknown = JSON.parse(body)
        resolve(typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})
      } catch {
        resolve({})
      }
    })
  })
}
