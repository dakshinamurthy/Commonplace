import { useCallback, useState } from 'react'
import { EMPTY_MESSAGE } from '../messages'
import { routeHash } from '../routes'
import { GraphCanvas } from './GraphCanvas'
import { GraphList } from './GraphList'
import { useGraph } from './useGraph'

// Opening a note is following its route, the same as a link in the Notes tab.
function openNote(noteId: string): void {
  window.location.hash = routeHash({ screen: 'note', id: noteId })
}

// Graph tab (wireframe 3): the canvas on the left, the list of the same notes on the right. If the
// graph library fails, the canvas is replaced by a notice and the list still opens notes (D-7).
export function Graph() {
  const state = useGraph()
  const [canvasFailed, setCanvasFailed] = useState(false)
  const markFailed = useCallback(() => setCanvasFailed(true), [])

  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not read your notes.</p>
  if (state.graph.nodes.length === 0) return <p>{EMPTY_MESSAGE}</p>
  return (
    <div className="graph">
      <div className="graph-main">
        {canvasFailed ? (
          <p role="status">The graph could not be drawn. Use the list to open your notes.</p>
        ) : (
          <GraphCanvas graph={state.graph} onOpen={openNote} onFailed={markFailed} />
        )}
        <p className="hint">Click a node to open the note.</p>
      </div>
      <div className="graph-side">
        <GraphList graph={state.graph} onOpen={openNote} />
      </div>
    </div>
  )
}
