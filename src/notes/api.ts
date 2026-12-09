import { fetchLocal } from '../net/fetchLocal'
// The one way `notes` reaches storage: the local DuckDB store's JSON API (server/store). The app
// keeps nothing in the browser. Vite forwards /api/store to the store in dev and preview.
const BASE = '/api/store'

// Every write, DELETE too, sends a JSON body, even an empty one: the store refuses writes that are
// not JSON. The browser adds Sec-Fetch-Site: same-origin itself.
export async function store<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (body === undefined && method !== 'GET') body = {}
  const response = await fetchLocal(`${BASE}${path}`, {
    method,
    ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error(`The store answered ${response.status} to ${method} ${path}.`)
  return (await response.json()) as T
}

export function idPath(...ids: string[]): string {
  return ids.map((id) => `/${encodeURIComponent(id)}`).join('')
}

// Image bytes travel as base64 in JSON. Chunked, because spreading a large array into
// String.fromCharCode overflows the call stack.
export async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  }
  return btoa(binary)
}
