import type { IncomingMessage } from 'node:http'
import { parseRepoName, type RepoName } from '../../src/repos/repoName.ts'
import { type Claude, watchStepTools } from '../recipes/claude.ts'
import { askArgs, SESSION_TOOLS } from './ask.ts'
import { readRepoReply } from './reply.ts'
import { FollowRefused, type RepoStore } from './store.ts'

// The /api/repos routes, behind reposPlugin's same-origin check. Each answers a status and a JSON
// body; the plugin sends it.
export type Answer = [number, object]
export interface Helper {
  claude: Claude
  store: RepoStore
  asking: Set<string> // repos with a question going, one at a time each
}

const MAX_BODY = 16 * 1024
const MAX_QUESTION = 2000
const REPO_PATH = /^\/([^/]+)\/([^/]+)(?:\/(refresh|ask))?$/

export async function route(req: IncomingMessage, path: string, helper: Helper): Promise<Answer> {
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
  if (req.method !== 'POST') return [405, { error: 'method' }]
  const body = await readJson(req)
  const repo = typeof body.repo === 'string' ? parseRepoName(body.repo) : undefined
  if (!repo) return [400, { error: 'name' }]
  return refused(() => store.follow(repo), 201)
}

async function refresh(repo: RepoName, store: RepoStore): Promise<Answer> {
  return refused(async () => (await store.refresh(repo)) ?? Promise.reject(new FollowRefused('not-found')), 200)
}

// A refused follow or refresh answers what went wrong, so the app can say it in words.
async function refused(work: () => Promise<object>, status: number): Promise<Answer> {
  try {
    return [status, await work()]
  } catch (error) {
    if (!(error instanceof FollowRefused)) throw error
    const code = { already: 409, 'not-found': 404, 'too-big': 413, offline: 502 }[error.problem]
    return [code, { error: error.problem, sizeBytes: error.sizeBytes }]
  }
}

async function ask(repo: RepoName, body: Record<string, unknown>, { claude, store, asking }: Helper): Promise<Answer> {
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question || question.length > MAX_QUESTION) return [400, { error: 'question' }]
  if (!(await store.view(repo))) return [404, { error: 'not found' }]
  const folder = store.folder(repo)
  if (asking.has(folder)) return [409, { error: 'busy' }]
  asking.add(folder)
  try {
    const printed = await claude(askArgs(folder, question), watchStepTools(SESSION_TOOLS))
    return [200, await readRepoReply(printed, folder)]
  } catch (error) {
    console.error('A repo question failed.', error instanceof Error ? error.name : '')
    return [502, { error: 'claude' }]
  } finally {
    asking.delete(folder)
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
