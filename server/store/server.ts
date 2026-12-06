import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { type Docling, doclingCli } from '../pdf/docling.ts'
import { pdfReceiver, type ReceivePdf } from '../pdf/ingest.ts'
import type { Store } from './database.ts'
import { readAttachment } from './draftsStore.ts'
import { Reply, RequestError, decodedId } from './requestError.ts'
import { type Body, findRoute } from './routes.ts'

const MAX_BODY = 25 * 1024 * 1024
const ATTACHMENT = /^\/api\/store\/attachments\/([^/]+)$/
// A PDF is sent as its own bytes, not JSON, since it has no size limit (pdf-ingest spike).
const PDFS = '/api/store/pdfs'

// Local only: it listens on 127.0.0.1 and answers only Host headers naming this machine, so a web
// page cannot reach it through DNS rebinding. Origin, when sent, must match Host, and Sec-Fetch-Site
// must not be cross-site or same-site, so another local page (another dev server, a preview) is
// refused (F-6, D-19). Writes are JSON, or on /pdfs `application/pdf` with `x-file-name` (D-10):
// either needs a CORS preflight that this server never approves.
export function refused(request: IncomingMessage, path: string): string | undefined {
  const host = (request.headers.host ?? '').replace(/:\d+$/, '')
  if (host !== 'localhost' && host !== '127.0.0.1') return 'Unknown host.'
  if (fromAnotherPage(request)) return 'Not from this app.'
  const writes = request.method !== 'GET' && request.method !== 'DELETE'
  return writes ? badWriteShape(request, path) : undefined
}

function badWriteShape(request: IncomingMessage, path: string): string | undefined {
  const type = request.headers['content-type'] ?? ''
  if (path !== PDFS) return type.startsWith('application/json') ? undefined : 'Send JSON.'
  return type.startsWith('application/pdf') && request.headers['x-file-name'] ? undefined : 'Send a PDF.'
}

// A request with neither header (curl, Node) is answered: only browsers send them, and a browser
// page is what this guards against (plan OQ-P6). `Origin: null` is a sandboxed or file page.
function fromAnotherPage(request: IncomingMessage): boolean {
  const site = request.headers['sec-fetch-site']
  if (site === 'cross-site' || site === 'same-site') return true
  const origin = request.headers.origin
  if (origin === undefined) return false
  return origin === 'null' || hostOf(origin) !== hostOf(`http://${request.headers.host ?? ''}`)
}

// host:port with the default port dropped; a value that is not a URL matches nothing.
function hostOf(value: string): string | undefined {
  return URL.canParse(value) ? new URL(value).host : undefined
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

async function handle(store: Store, receivePdf: ReceivePdf, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = url.pathname
  const problem = refused(request, path)
  if (problem) return send(response, 403, { error: problem })
  if (request.method === 'POST' && path === PDFS) return send(response, 200, await receivePdf(store, request))
  const image = request.method === 'GET' ? ATTACHMENT.exec(path) : null
  if (image) return sendAttachment(store, decodedId(image[1]!), response)
  return answerRoute(store, request, response, url)
}

// The JSON routes (routes.ts); split from `handle` to keep each under the complexity limit.
async function answerRoute(store: Store, request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  const found = findRoute(request.method ?? 'GET', url.pathname)
  if (!found) return send(response, 404, { error: 'Not found.' })
  const answer = await found.handle(store, found.params, await readBody(request, found.maxBody ?? MAX_BODY), url.searchParams)
  if (answer instanceof Reply) return send(response, answer.status, answer.body)
  send(response, 200, answer)
}

// Every failure is answered, never swallowed: a refused request with its own status and reason,
// anything else logged and answered with a 500. Tests pass their own Docling.
export function storeServer(store: Store, docling: Docling = doclingCli()): Server {
  const receivePdf = pdfReceiver(docling)
  return createServer((request, response) => {
    handle(store, receivePdf, request, response).catch((failure: unknown) => {
      // A refused body may still be arriving; closing the connection stops it.
      if (failure instanceof RequestError) return send(response.setHeader('connection', 'close'), failure.status, { error: failure.message })
      console.error('Store request failed:', request.method, request.url, failure)
      if (!response.headersSent) send(response, 500, { error: 'The store could not do that.' })
    })
  })
}
