import './app.css'
import { Inbox } from './inbox/Inbox'
import { useDrafts } from './inbox/useDrafts'
import { EMPTY_MESSAGE } from './messages'
import { Notes } from './notes/Notes'
import { type Route, routeHash, useRoute } from './routes'

const TABS = [
  { label: 'Inbox', screen: 'inbox' },
  { label: 'Notes', screen: 'notes' },
  { label: 'Graph', screen: 'graph' },
] as const

// D-24: shown on every screen, because anyone using this browser profile can read the notes.
const PRIVACY_NOTICE =
  'Data lives only in this browser — anyone using this browser profile can read your notes. Export regularly.'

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
        <h1>Commonplace</h1>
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

// A single note is opened from the Notes tab, so that tab stays active on `#/notes/:id`.
function isActiveTab(route: Route, screen: Route['screen']): boolean {
  return route.screen === screen || (route.screen === 'note' && screen === 'notes')
}

function Screen({ route }: { route: Route }) {
  if (route.screen === 'inbox') return <Inbox />
  // One component for both routes, so the search keeps its query while a note is opened beside it.
  if (route.screen === 'notes') return <Notes selectedId={undefined} />
  if (route.screen === 'note') return <Notes selectedId={route.id} />
  // The Graph arrives in a later task; until then it is empty.
  return <p>{EMPTY_MESSAGE}</p>
}
