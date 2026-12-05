import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { type Claude, claudeCli } from '../recipes/claude.ts'
import { sameOrigin } from '../recipes/recipesPlugin.ts'
import { gitCli, type Git } from './git.ts'
import { type Helper, route } from './routes.ts'
import { RepoStore } from './store.ts'

const ROUTE = '/api/repos'

// Followed GitHub repos (issue #33), mounted like recipes: only where Commonplace runs on this
// computer, and only for the app's own page (same-origin). Clones live under `home`/repos; tests
// point COMMONPLACE_HOME at a folder of their own.
export function reposPlugin(claude: Claude = claudeCli(), git: Git = gitCli(), home = process.env.COMMONPLACE_HOME ?? join(homedir(), '.commonplace')): Plugin {
  const helper: Helper = { claude, store: new RepoStore(home, git), asking: new Set() }
  const handle = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (path !== ROUTE && !path.startsWith(`${ROUTE}/`)) return next()
    if (!sameOrigin(req)) return send(res, 403, { error: 'origin' })
    route(req, path.slice(ROUTE.length), helper).then(
      ([status, body]) => send(res, status, body),
      (error: unknown) => {
        console.error('Repo request failed.', error instanceof Error ? error.name : '')
        send(res, 500, { error: 'internal' })
      },
    )
  }
  return {
    name: 'commonplace-repos',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  }
}

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
