import './tokens.css'
import './app.css'
import { DEMO_BANNER, isDemo } from './demoMode'
import { Inbox } from './inbox/Inbox'
import { useDrafts } from './inbox/useDrafts'
import { Graph } from './graph/Graph'
import { NOTE_NOT_FOUND } from './messages'
import { NewMenu } from './NewMenu'
import { Notes } from './notes/Notes'
import { Recipes } from './recipes/Recipes'
import { type Route, routeHash, useRoute } from './routes'
import { Settings } from './settings/Settings'

// Graph is hidden from the tabs in this version, until + New, Inbox and Notes are signed off; the
// screen still opens at #/graph so it stays tested.
const TABS = [
  { label: 'Inbox', screen: 'inbox' },
  { label: 'Notes', screen: 'notes' },
  { label: 'Recipes', screen: 'recipes' },
] as const

// D-24: shown on every screen, because anyone using this browser profile can read the notes. URL
// notes R-009: it also says what goes online, so the promise stays true; recipes (2026-12-04) are on
// disk and go online when run.
const PRIVACY_NOTICE =
  'Your notes, screenshots and tags stay in this browser — anyone using this browser profile can read your notes. Recipes and the documents you give them stay on this computer in ~/.commonplace. Commonplace only goes online to fetch the title of a link you add, and when you run a recipe, which Claude Code carries out in your browser.'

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
  const drafts = useDrafts()
  const draftCount = drafts.status === 'ready' ? drafts.drafts.length : 0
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
              {tab.label}
              {tab.screen === 'inbox' && draftCount > 0 && ` (${draftCount})`}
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
        <NewMenu />
        <Settings />
      </div>
    </div>
  )
}

// A single note is opened from the Notes tab, so that tab stays active on `#/notes/:id`.
function isActiveTab(route: Route, screen: Route['screen']): boolean {
  return route.screen === screen || (route.screen === 'note' && screen === 'notes')
}

function Screen({ route }: { route: Route }) {
  if (route.screen === 'inbox') return <Inbox />
  if (route.screen === 'recipes') return <Recipes />
  // One component for both routes, so the search keeps its query while a note is opened beside it.
  if (route.screen === 'notes') return <Notes selectedId={undefined} />
  if (route.screen === 'note') return <Notes selectedId={route.id} />
  // No lookup and no echo: the address is untrusted and carries no id (TC-SEC-015).
  if (route.screen === 'note-not-found') return <p role="alert">{NOTE_NOT_FOUND}</p>
  return <Graph />
}
