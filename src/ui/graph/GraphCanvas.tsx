import { useEffect, useRef } from 'react'
import { drawGraph } from './drawGraph'
import { keepCytoscapeStyleOutOfTheDocument } from './cytoscapeStyles'
import { type GraphModel, summarize } from './graphModel'

type GraphCanvasProps = { graph: GraphModel; onOpen: (noteId: string) => void; onFailed: () => void }

// The picture of the graph. Clicking a node opens its note; the list beside it does the same for
// the keyboard, so the canvas itself is a labelled image rather than a set of controls.
export function GraphCanvas({ graph, onOpen, onFailed }: GraphCanvasProps) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = container.current
    if (!element) return
    keepCytoscapeStyleOutOfTheDocument(element.ownerDocument)
    let cancelled = false
    let drawn: { destroy: () => void } | undefined
    drawGraph(element, graph, { onOpen, colour: getComputedStyle(element).color, cancelled: () => cancelled }).then((result) => {
      if (!result.ok) return !cancelled && onFailed()
      if (cancelled) result.graph.destroy()
      else drawn = result.graph
    })
    return () => {
      cancelled = true
      drawn?.destroy()
    }
  }, [graph, onOpen, onFailed])

  return (
    <div
      ref={container}
      className="graph-canvas"
      role="img"
      aria-label={`Graph of ${summarize(graph).replace(',', ' and')}. Use the list to open a note from the keyboard.`}
    />
  )
}
