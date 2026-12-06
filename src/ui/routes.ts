import { useEffect, useSyncExternalStore } from 'react'

// D-19: tabs on hash routes. You and Discover (read-unread prototype v2) replace Inbox and Notes;
// the old addresses still open You, so saved links keep working.
export type Route =
  | { screen: 'you' }
  | { screen: 'discover' }
  | { screen: 'graph' }
  | { screen: 'recipes' }
  | { screen: 'repos' }
  | { screen: 'note'; id: string }
  // A note address that is not exactly one UUID. It carries no id, so a crafted address can neither
  // reach the database nor be shown back (TC-SEC-015, M-11).
  | { screen: 'note-not-found' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const YOU: Route = { screen: 'you' }

// Anything that is not exactly one of the routes is You, except an address under `#/notes/`
// that is not exactly one UUID, which is "Note not found" (security review, route params).
export function parseRoute(hash: string): Route {
  const [prefix, first, second, ...extra] = hash.split('/')
  if (prefix !== '#') return YOU
  if (first === 'notes' && second !== undefined) return parseNoteId(second, extra)
  if (second !== undefined || extra.length > 0) return YOU
  return parseTab(first)
}

function parseNoteId(id: string, extra: string[]): Route {
  if (extra.length === 0 && UUID.test(id)) return { screen: 'note', id: id.toLowerCase() }
  return { screen: 'note-not-found' }
}

function parseTab(name: string | undefined): Route {
  if (name === 'discover') return { screen: 'discover' }
  if (name === 'graph') return { screen: 'graph' }
  if (name === 'recipes') return { screen: 'recipes' }
  if (name === 'repos') return { screen: 'repos' }
  return YOU
}

export function routeHash(route: Route): string {
  if (route.screen === 'note') return `#/notes/${route.id}`
  if (route.screen === 'note-not-found') return '#/you'
  return `#/${route.screen}`
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

// Follows the address bar; an unknown hash is replaced (not pushed) with the route it resolves to.
// "Note not found" keeps its address, so the user can see which link was wrong.
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const route = parseRoute(hash)
  const canonical = routeHash(route)

  useEffect(() => {
    if (route.screen !== 'note-not-found' && hash !== canonical) window.location.replace(canonical)
  }, [hash, canonical, route.screen])

  return route
}
