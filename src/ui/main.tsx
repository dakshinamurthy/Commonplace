import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { importFromBrowserOnce } from '../notes'
import { App } from './App'
import { ImportFailed } from './ImportFailed'
import { logFailure } from './logFailure'
import { followSystemTheme } from './theme'

const container = document.getElementById('root')
if (!container) throw new Error('index.html is missing the #root element')

followSystemTheme()

// Notes kept in the browser before the DuckDB store move over once, before the first screen reads.
// A failed move is never silent: it is logged and the user sees ImportFailed instead of the app.
const root = createRoot(container)
importFromBrowserOnce().then(
  () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  (error: unknown) => {
    logFailure('Could not move the notes kept in this browser.', error)
    root.render(<ImportFailed />)
  },
)
