import './tokens.css'
import './app.css'
import { DEMO_BANNER, isDemo } from './demoMode'
import { Discover } from './Discover'
import { useDrafts } from './inbox/useDrafts'
import { Graph } from './graph/Graph'
import { NOTE_NOT_FOUND } from './messages'
import { NewMenu } from './NewMenu'
import { PRIVACY_NOTICE } from './privacyNotice'
import { Recipes } from './recipes/Recipes'
import { Repos } from './repos/Repos'
import { AskLearn } from './learn/AskLearn'
import { Library } from './learn/Library'
import { Player } from './learn/Player'
import { recipesTabLabel, useWaitingCount } from './recipes/useWaiting'
import { useNoteSearch } from './notes/useNoteSearch'
import { type Route, routeHash, useRoute } from './routes'
import { SyncFolder } from './SyncFolder'
import { Settings } from './settings/Settings'
import { You } from './you/You'
import { unreadCount } from './you/youItems'

// Graph is hidden from the tabs in this version; the screen still opens at #/graph so it stays tested.
const TABS = [
  { label: 'You', screen: 'you' },
  { label: 'Discover', screen: 'discover' },
  { label: 'Recipes', screen: 'recipes' },
  { label: 'Repos', screen: 'repos' },
  { label: 'Ask & Learn', screen: 'ask' },
  { label: 'Library', screen: 'library' },
] as const


export function App() {
  // M-15: crypto.randomUUID() and the File System Access API need a secure context.
  if (!window.isSecureContext) return <InsecureContext />
  return <Shell />
}

function InsecureContext() {
  return (
    <main className="page">
      <p role="alert">Open over HTTPS or localhost</p>
    </main>
  )
}

function Shell() {
  const route = useRoute()
  const unread = useUnreadCount()
  const waiting = useWaitingCount()
  return (
    <div className="page">
      <header>
        <TitleRow />
        {isDemo() && (
          <p role="status" className="banner">
            {DEMO_BANNER}
          </p>
        )}
        <nav aria-label="Screens">
          {TABS.map((tab) => (
            <a
              key={tab.screen}
              href={routeHash({ screen: tab.screen })}
              aria-current={isActiveTab(route, tab.screen) ? 'page' : undefined}
            >
              {tabLabel(tab, { unread, waiting })}
            </a>
          ))}
        </nav>
      </header>
      <main>
        <Screen route={route} />
      </main>
      <p role="note" className="notice">
        {PRIVACY_NOTICE}
      </p>
    </div>
  )
}

// The same on every screen: the app's name, then + New and Settings at the right.
function TitleRow() {
  return (
    <div className="title-row">
      <h1>Commonplace</h1>
      <div className="header-actions">
        <SyncFolder />
        <NewMenu />
        <Settings />
      </div>
    </div>
  )
}

// You shows what is unread there; Recipes, the runs waiting for a yes (D-13).
function tabLabel(tab: (typeof TABS)[number], { unread, waiting }: { unread: number; waiting: number }): string {
  if (tab.screen === 'you' && unread > 0) return `${tab.label} (${unread})`
  if (tab.screen === 'recipes') return recipesTabLabel(waiting)
  return tab.label
}

// The You tab's count is what is unread there, drafts and notes together.
function useUnreadCount(): number {
  const drafts = useDrafts()
  const notes = useNoteSearch()
  if (drafts.status !== 'ready' || notes.status !== 'ready') return 0
  return unreadCount(drafts.drafts, notes.index.all())
}

// A note is opened from You, so that tab stays active on `#/notes/:id`; a course or deck from the Library.
function isActiveTab(route: Route, screen: Route['screen']): boolean {
  return route.screen === screen || (route.screen === 'note' && screen === 'you') || (route.screen === 'learning' && screen === 'library')
}

function Screen({ route }: { route: Route }) {
  if (route.screen === 'recipes') return <Recipes />
  if (route.screen === 'repos') return <Repos />
  if (route.screen === 'ask') return <AskLearn />
  if (route.screen === 'library') return <Library />
  if (route.screen === 'learning') return <Player id={route.id} />
  // One component for both routes, so the search keeps its query while a note is opened beside it.
  if (route.screen === 'you') return <You selectedId={undefined} />
  if (route.screen === 'note') return <You selectedId={route.id} />
  if (route.screen === 'discover') return <Discover />
  // No lookup and no echo: the address is untrusted and carries no id (TC-SEC-015).
  if (route.screen === 'note-not-found') return <p role="alert">{NOTE_NOT_FOUND}</p>
  return <Graph />
}
