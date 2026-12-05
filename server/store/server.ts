import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { doclingCli } from '../pdf/docling.ts'
import { receivePdf } from '../pdf/ingest.ts'
import type { Store } from './database.ts'
import { readAttachment } from './draftsStore.ts'
import { RequestError, decodedId } from './requestError.ts'
import { type Body, findRoute } from './routes.ts'

const MAX_BODY = 25 * 1024 * 1024
const ATTACHMENT = /^\/api\/store\/attachments\/([^/]+)$/
// A PDF is sent as its own bytes, not JSON, since it has no size limit (pdf-ingest spike).
const PDFS = '/api/store/pdfs'
const docling = doclingCli()

// Local only: it listens on 127.0.0.1 and answers only Host headers naming this machine, so a web
// page cannot reach it through DNS rebinding. Writes need a JSON body (a PDF upload, a PDF body),
// which a cross-site page can send only after a CORS preflight that this server never approves.
function refused(request: IncomingMessage, path: string): string | undefined {
  const host = (request.headers.host ?? '').replace(/:\d+$/, '')
  if (host !== 'localhost' && host !== '127.0.0.1') return 'Unknown host.'
  const writes = request.method !== 'GET' && request.method !== 'DELETE'
  const type = path === PDFS ? 'application/pdf' : 'application/json'
  if (writes && !request.headers['content-type']?.startsWith(type)) return path === PDFS ? 'Send a PDF.' : 'Send JSON.'
  return undefined
}

function parseJson(text: string): Body {
  try {
    return JSON.parse(text) as Body
  } catch {
    throw new RequestError(400, 'The body is not JSON.')
  }
}

async function readBody(request: IncomingMessage): Promise<Body> {
  if (Number(request.headers['content-length'] ?? 0) > MAX_BODY) throw new RequestError(413, 'The body is too large.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new RequestError(413, 'The body is too large.')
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
  const path = new URL(request.url ?? '/', 'http://localhost').pathname
  const problem = refused(request, path)
  if (problem) return send(response, 403, { error: problem })
  if (request.method === 'POST' && path === PDFS) return send(response, 200, await receivePdf(store, request, docling))
  const image = request.method === 'GET' ? ATTACHMENT.exec(path) : null
  if (image) return sendAttachment(store, decodedId(image[1]!), response)
  const found = findRoute(request.method ?? 'GET', path)
  if (!found) return send(response, 404, { error: 'Not found.' })
  send(response, 200, await found.handle(store, found.params, await readBody(request)))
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
