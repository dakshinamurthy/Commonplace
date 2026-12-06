import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { type Claude, claudeCli } from '../recipes/claude.ts'
import { sameOrigin } from '../recipes/recipesPlugin.ts'
import { gitCli, type Git, versionChecked } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { type Helper, route } from './routes.ts'
import { RepoStore } from './store.ts'

const ROUTE = '/api/repos'

// Followed GitHub repos (issue #33), mounted like recipes: only where Commonplace runs on this
// computer, and only for the app's own page (same-origin). Clones and the chunk index live under
// `home`/repos; tests point COMMONPLACE_HOME at a folder of their own. The helper is made inside the
// server hooks and the index opens on the first request, so loading the config (vitest, vite build)
// never creates index.duckdb (TC-033, security F-5); it closes with the server.
export function reposPlugin(claude: Claude = claudeCli(), git: Git = versionChecked(gitCli()), home = process.env.COMMONPLACE_HOME ?? join(homedir(), '.commonplace')): Plugin {
  const mount = (server: ViteDevServer | PreviewServer) => {
    const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
    const store = new RepoStore(home, git, db)
    const helper: Helper = { claude, store, db, asking: new Set() }
    server.middlewares.use(handler(helper))
    // Jobs are aborted and waited for before the index closes (security F-5).
    server.httpServer?.on('close', () => store.close().catch((error: unknown) => console.error('Could not close the repo index.', error instanceof Error ? error.name : '')))
  }
  return { name: 'commonplace-repos', configureServer: mount, configurePreviewServer: mount }
}

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

function handler(helper: Helper): Middleware {
  return (req, res, next) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (path !== ROUTE && !path.startsWith(`${ROUTE}/`)) return next()
    if (!localOnly(req)) return send(res, 403, { error: 'origin' })
    route(req, path.slice(ROUTE.length), helper).then(
      ([status, body]) => send(res, status, body),
      (error: unknown) => {
        console.error('Repo request failed.', error instanceof Error ? error.name : '')
        send(res, 500, { error: 'internal' })
      },
    )
  }
}

// Security F-1: same-origin alone trusts whatever Host the browser sent, so a rebound hostname
// (DNS rebinding) or a LAN machine would pass. The Host must name this computer and the peer
// must be loopback before the same-origin check means anything.
export function localOnly(req: IncomingMessage): boolean {
  return loopbackHost(req.headers.host ?? '') && loopbackPeer(req.socket.remoteAddress ?? '') && sameOrigin(req)
}

function loopbackHost(host: string): boolean {
  const name = host.replace(/:\d+$/, '').toLowerCase()
  return name === 'localhost' || name.endsWith('.localhost') || name === '[::1]' || /^127(\.\d{1,3}){3}$/.test(name)
}

function loopbackPeer(address: string): boolean {
  return address === '::1' || /^(::ffff:)?127(\.\d{1,3}){3}$/.test(address)
}

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
