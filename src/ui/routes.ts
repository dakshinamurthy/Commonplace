import { useEffect, useSyncExternalStore } from 'react'

// D-19: three tabs on hash routes, so static hosting and the single-file demo both work.
export type Route =
  | { screen: 'inbox' }
  | { screen: 'notes' }
  | { screen: 'graph' }
  | { screen: 'note'; id: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INBOX: Route = { screen: 'inbox' }

// Anything that is not exactly one of the routes (including a note id that is not a UUID) is the
// Inbox, so a crafted hash never reaches a screen as data (security review, route params).
export function parseRoute(hash: string): Route {
  const [prefix, first, second, ...extra] = hash.split('/')
  if (prefix !== '#' || extra.length > 0) return INBOX
  if (second === undefined) return parseTab(first)
  if (first === 'notes' && UUID.test(second)) return { screen: 'note', id: second.toLowerCase() }
  return INBOX
}

function parseTab(name: string | undefined): Route {
  if (name === 'notes') return { screen: 'notes' }
  if (name === 'graph') return { screen: 'graph' }
  return INBOX
}

export function routeHash(route: Route): string {
  if (route.screen === 'note') return `#/notes/${route.id}`
  return `#/${route.screen}`
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

// Follows the address bar; an unknown hash is replaced (not pushed) with the route it resolves to.
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const route = parseRoute(hash)
  const canonical = routeHash(route)

  useEffect(() => {
    if (hash !== canonical) window.location.replace(canonical)
  }, [hash, canonical])

  return route
}
