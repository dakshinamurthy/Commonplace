import type { IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { isRepoAnswer } from '../../src/repos/answer.ts'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Claude } from '../../server/recipes/claude.ts'
import type { Git } from '../../server/repos/git.ts'
import { IndexDb } from '../../server/repos/indexDb.ts'
import { route } from '../../server/repos/routes.ts'
import { RepoStore } from '../../server/repos/store.ts'
import type { Asked } from './checks.ts'

// What one question produced, beyond what the checks read.
export interface AskResult extends Asked {
  model: string // the generation model, from claude's first event
  latencyMs: number
  error?: string // why there is no answer
}

export interface Asker {
  ask(repo: string, question: string): Promise<AskResult>
}

// Asks the way the app does: RepoStore follows the repo (with the harness's git, which pins it) and
// indexes it into its own chunk index, and once that is done the question goes through the
// helper's own POST /api/repos/:owner/:name/ask route, so retrieval, the prompt, the tool watch and
// the answer checks are the helper's. Only `claude` is wrapped, to record what was sent and printed.
export function repoAsker(home: string, git: Git, claude: Claude): Asker {
  const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
  const store = new RepoStore(home, git, db)
  const followed = new Map<string, Promise<unknown>>()
  return {
    async ask(repo, question) {
      const name = parseRepoName(repo)
      if (!name) throw new Error(`not a repo name: ${repo}`)
      if (!followed.has(repo)) followed.set(repo, store.follow(name).then(() => store.indexed(name)))
      await followed.get(repo)
      const recorder = recording(claude)
      const started = performance.now()
      const [status, body] = await route(postJson({ question }), `/${name.owner}/${name.name}/ask`, { claude: recorder.claude, store, db, asking: new Set() })
      return resultOf({ question, status, body, latencyMs: Math.round(performance.now() - started), call: recorder.call })
    },
  }
}

interface Call {
  args: string[]
  printed?: string
  error?: string
}

function recording(claude: Claude): { claude: Claude; call: Call[] } {
  const call: Call[] = []
  return {
    call,
    claude: async (args, watch) => {
      const made: Call = { args }
      call.push(made)
      try {
        made.printed = await claude(args, watch)
        return made.printed
      } catch (error) {
        made.error = error instanceof Error ? error.message : String(error)
        throw error // the route turns it into its 502, as in the app
      }
    },
  }
}

function postJson(body: object): IncomingMessage {
  const request = new PassThrough()
  request.end(JSON.stringify(body))
  return Object.assign(request, { method: 'POST' }) as unknown as IncomingMessage
}

interface Outcome {
  question: string
  status: number
  body: object
  latencyMs: number
  call: Call[]
}

function resultOf({ question, status, body, latencyMs, call }: Outcome): AskResult {
  const [made] = call
  const answer = status === 200 && isRepoAnswer(body) ? body : undefined
  return {
    question,
    status,
    answer,
    prompt: argAfter(made?.args, '-p'),
    systemPrompt: argAfter(made?.args, '--append-system-prompt'),
    ...sessionOf(made?.printed ?? ''),
    claudeCalls: call.length,
    latencyMs,
    ...(answer ? {} : { error: [JSON.stringify(body), made?.error].filter(Boolean).join(': ') }),
  }
}

// The tools and model the session started with, from claude's first event.
function sessionOf(printed: string): { tools?: string[]; model: string } {
  const init = initEvent(printed)
  const tools = Array.isArray(init?.tools) ? init.tools.map(String) : undefined
  return { tools, model: typeof init?.model === 'string' ? init.model : 'unknown' }
}

function argAfter(args: string[] | undefined, flag: string): string {
  const at = args?.indexOf(flag) ?? -1
  return at >= 0 ? (args?.[at + 1] ?? '') : ''
}

function initEvent(printed: string): Record<string, unknown> | undefined {
  for (const line of printed.split('\n')) {
    const event = parseLine(line)
    if (event?.type === 'system' && event.subtype === 'init') return event
  }
  return undefined
}

function parseLine(line: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(line)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined // a line that isn't an event
  }
}
