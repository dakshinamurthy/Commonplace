import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { sameOrigin } from '../recipes/recipesPlugin.ts'
import type { Store } from './database.ts'
import { readAttachment } from './draftsStore.ts'
import { Reply, RequestError, decodedId } from './requestError.ts'
import { type Body, findRoute } from './routes.ts'

const MAX_BODY = 25 * 1024 * 1024
const ATTACHMENT = /^\/api\/store\/attachments\/([^/]+)$/

// Local only: it listens on 127.0.0.1 and answers only Host headers naming this machine, so a web
// page cannot reach it through DNS rebinding. Every write (POST, PATCH, PUT, DELETE) must also come
// from the app's own page and carry JSON, so another site can neither queue a paid classify run nor
// delete data (D-36, F-13). The same-origin rule is the recipes helper's.
export function refused(request: IncomingMessage): string | undefined {
  const host = (request.headers.host ?? '').replace(/:\d+$/, '')
  if (host !== 'localhost' && host !== '127.0.0.1') return 'Unknown host.'
  if (request.method === 'GET') return undefined
  if (!sameOrigin(request)) return 'Same site only.'
  if (!request.headers['content-type']?.startsWith('application/json')) return 'Send JSON.'
  return undefined
}

function parseJson(text: string): Body {
  try {
    return JSON.parse(text) as Body
  } catch {
    throw new RequestError(400, 'The body is not JSON.')
  }
}

async function readBody(request: IncomingMessage, maxBody: number): Promise<Body> {
  if (Number(request.headers['content-length'] ?? 0) > maxBody) throw new RequestError(413, 'The body is too large.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > maxBody) throw new RequestError(413, 'The body is too large.')
    chunks.push(chunk as Buffer)
  }
  return chunks.length === 0 ? {} : parseJson(Buffer.concat(chunks).toString('utf8'))
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value ?? null))
}

async function sendAttachment(store: Store, id: string, response: ServerResponse): Promise<void> {
  const attachment = await readAttachment(store, id)
  if (!attachment) return send(response, 404, { error: 'No such image.' })
  response.writeHead(200, { 'content-type': attachment.mime, 'x-content-type-options': 'nosniff' }).end(attachment.data)
}

async function handle(store: Store, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const problem = refused(request)
  if (problem) return send(response, 403, { error: problem })
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = url.pathname
  const image = request.method === 'GET' ? ATTACHMENT.exec(path) : null
  if (image) return sendAttachment(store, decodedId(image[1]!), response)
  const found = findRoute(request.method ?? 'GET', path)
  if (!found) return send(response, 404, { error: 'Not found.' })
  const answer = await found.handle(store, found.params, await readBody(request, found.maxBody ?? MAX_BODY), url.searchParams)
  if (answer instanceof Reply) return send(response, answer.status, answer.body)
  send(response, 200, answer)
}

// Every failure is answered, never swallowed: a refused request with its own status and reason,
// anything else logged and answered with a 500.
export function storeServer(store: Store): Server {
  return createServer((request, response) => {
    handle(store, request, response).catch((failure: unknown) => {
      // A refused body may still be arriving; closing the connection stops it.
      if (failure instanceof RequestError) return send(response.setHeader('connection', 'close'), failure.status, { error: failure.message })
      console.error('Store request failed:', request.method, request.url, failure)
      if (!response.headersSent) send(response, 500, { error: 'The store could not do that.' })
    })
  })
}
