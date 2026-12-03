import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { importFromBrowserOnce } from '../notes'
import { App } from './App'
import { logFailure } from './logFailure'
import { followSystemTheme } from './theme'

const container = document.getElementById('root')
if (!container) throw new Error('index.html is missing the #root element')

followSystemTheme()

// Notes kept in the browser before the DuckDB store move over once, before the first screen reads.
// A failed move is logged and the app still opens; the next load tries again.
void importFromBrowserOnce()
  .catch((error: unknown) => logFailure('Could not move the notes kept in this browser.', error))
  .finally(() =>
    createRoot(container).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
