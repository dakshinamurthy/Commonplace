import './tokens.css'
import './app.css'
import { DEMO_BANNER, isDemo } from './demoMode'
import { Discover } from './Discover'
import { useDrafts } from './inbox/useDrafts'
import { Graph } from './graph/Graph'
import { NOTE_NOT_FOUND } from './messages'
import { NewMenu } from './NewMenu'
import { Recipes } from './recipes/Recipes'
import { Repos } from './repos/Repos'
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
] as const

// D-24: shown on every screen, because anyone who can open the store's file can read the notes. URL
// notes R-009: it also says what goes online, so the promise stays true. Recipes (2026-12-04) are
// files in ~/.commonplace and go online when run. PDFs (D-20): models come once from pdf:setup.
// Followed repos (repo-qa): copied and asked about online.
export const PRIVACY_NOTICE =
  'Your notes, screenshots and tags stay on this computer, in a local DuckDB file — anyone who can open that file can read your notes. Recipes and the documents you give them stay on this computer in ~/.commonplace. Commonplace goes online only to fetch the title of a link you add, to send the text read from a screenshot (never the image) to Claude, through your claude command, for a suggested title and tags, when you run a recipe, including scheduled runs, which Claude Code carries out in your browser, and when you ask Claude about a PDF, which sends the parts of it that match your question (never the file). PDFs are converted on this computer, offline: npm run pdf:setup downloads the converter\'s models once. Followed GitHub repos are copies in ~/.commonplace/repos: Commonplace goes online to copy one when you follow it or press Refresh, and sends your question, with the chunks of the repo picked for it, to Claude through your claude command.'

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

// A note is opened from You, so that tab stays active on `#/notes/:id`.
function isActiveTab(route: Route, screen: Route['screen']): boolean {
  return route.screen === screen || (route.screen === 'note' && screen === 'you')
}

function Screen({ route }: { route: Route }) {
  if (route.screen === 'recipes') return <Recipes />
  if (route.screen === 'repos') return <Repos />
  // One component for both routes, so the search keeps its query while a note is opened beside it.
  if (route.screen === 'you') return <You selectedId={undefined} />
  if (route.screen === 'note') return <You selectedId={route.id} />
  if (route.screen === 'discover') return <Discover />
  // No lookup and no echo: the address is untrusted and carries no id (TC-SEC-015).
  if (route.screen === 'note-not-found') return <p role="alert">{NOTE_NOT_FOUND}</p>
  return <Graph />
}
