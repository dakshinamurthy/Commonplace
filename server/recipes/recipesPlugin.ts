import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { type Claude, claudeCli } from './claude.ts'
import { launchd } from './launchd.ts'
import { type Helper, route } from './routes.ts'
import { Runs } from './runs.ts'
import { RecipeStore } from './store.ts'

const ROUTE = '/api/recipes'

// The local helper (D1): starts Claude Code on this machine for the app's own page only. Mounted in
// `vite` and `vite preview` like page-meta, so it exists only where Commonplace runs locally; the
// demo has none. Another site in the browser can't use it: every request must be same-origin.
// Recipes, documents and runs are files under `home` (store.ts); tests point COMMONPLACE_HOME at a
// folder of their own.
export function recipesPlugin(claude: Claude = claudeCli(), home = process.env.COMMONPLACE_HOME ?? join(homedir(), '.commonplace')): Plugin {
  const store = new RecipeStore(home)
  const runs = new Runs(claude, (run) => store.saveRun(run))
  const helper: Helper = { claude, runs, store, launchd: launchd(home) }
  const handle = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (!path.startsWith(`${ROUTE}/`)) return next()
    if (!sameOrigin(req)) return send(res, 403, { error: 'origin' })
    route(req, path.slice(ROUTE.length), helper).then(
      ([status, body]) => send(res, status, body),
      (error: unknown) => {
        console.error('Recipe request failed.', error instanceof Error ? error.name : '')
        send(res, 500, { error: 'internal' })
      },
    )
  }
  return {
    name: 'commonplace-recipes',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  }
}

// Browsers send Sec-Fetch-Site on every fetch; anything but the app's own page is refused, and an
// Origin header, when present, must name this server.
export function sameOrigin(req: IncomingMessage): boolean {
  if (req.headers['sec-fetch-site'] !== 'same-origin') return false
  const origin = req.headers.origin
  return origin === undefined || origin === `http://${req.headers.host}`
}

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
