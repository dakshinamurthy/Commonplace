import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { pageMeta } from './pageMeta.ts'

const ROUTE = '/api/page-meta'

// Mounts GET /api/page-meta in `vite` (dev) and `vite preview`, same origin as the app, so the
// CSP stays `connect-src 'self'` (ADR 0007). The demo config does not use it, so the demo has none.
export function pageMetaPlugin(): Plugin {
  return {
    name: 'commonplace-page-meta',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  }
}

function handle(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname !== ROUTE) return next()
  if (req.method !== 'GET') return send(res, 405, { error: 'method' })
  pageMeta(url.searchParams.get('url') ?? '', (page) => fetch(page, { redirect: 'follow' })).then(
    (answer) => send(res, answer.status, answer.body),
    // pageMeta answers every page failure itself; reaching here is a bug in it, so say so loudly.
    (error: unknown) => {
      console.error('page-meta failed unexpectedly', error instanceof Error ? error.name : 'UnknownError')
      send(res, 500, { error: 'internal' })
    },
  )
}

function send(res: ServerResponse, status: number, body: object): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
