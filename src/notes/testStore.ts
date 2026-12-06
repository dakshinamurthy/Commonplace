// Test helper: a fresh in-memory DuckDB store behind the real HTTP server, with `fetch` sending
// the app's /api/store requests to it. Unit tests then run the app's storage code unchanged.
import type { AddressInfo } from 'node:net'
import { vi } from 'vitest'
import { Store } from '../../server/store/database.ts'
import { storeServer } from '../../server/store/server.ts'

// `opened` gets the store itself, for writes the app has no route for (a converted PDF note).
export async function startTestStore(opened?: (store: Store) => void): Promise<() => Promise<void>> {
  const store = await Store.open(':memory:')
  opened?.(store)
  const server = storeServer(store)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`
  const realFetch = globalThis.fetch
  // Node's fetch is not a browser, so it sends the same-origin header the app's page would (D-36).
  const fromPage = (init?: RequestInit) => ({ ...init, headers: { ...(init?.headers as Record<string, string>), 'sec-fetch-site': 'same-origin' } })
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => (input.startsWith('/') ? realFetch(`${origin}${input}`, fromPage(init)) : realFetch(input, init)))
  return async () => {
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
}
