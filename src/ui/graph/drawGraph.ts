import type cytoscape from 'cytoscape'
import { logFailure } from '../logFailure'
import type { GraphModel } from './graphModel'

type Library = { default: (options: cytoscape.CytoscapeOptions) => cytoscape.Core }
export type LoadLibrary = () => Promise<Library>
// `cancelled` says the screen was released while the library loaded; then nothing is drawn.
export type DrawOptions = { onOpen: (noteId: string) => void; colour: string; cancelled: () => boolean }
export type Drawn = { ok: true; graph: cytoscape.Core } | { ok: false }

// Cytoscape is fetched only when the Graph opens, so the other tabs do not carry it (D-7).
const loadCytoscape: LoadLibrary = () => import('cytoscape')

// Draws the graph with Cytoscape's built-in force layout (D-7). A library that cannot load or draw
// is reported as `{ ok: false }` so the list beside it keeps working (design, failure behaviour).
// Labels come only from `data(label)`, which Cytoscape paints as canvas text; no HTML-label or popper
// plugin is used, and nothing is selected by title (security review, implementation constraints).
export async function drawGraph(
  container: HTMLElement,
  model: GraphModel,
  options: DrawOptions,
  load: LoadLibrary = loadCytoscape,
): Promise<Drawn> {
  try {
    const { default: create } = await load()
    // Two graphs in one container would destroy each other's canvas when the first is released.
    if (options.cancelled()) return { ok: false }
    const graph = create({
      container,
      elements: toElements(model),
      style: styleFor(options.colour),
      layout: { name: 'cose', animate: false },
    })
    graph.on('tap', 'node', (event) => options.onOpen(event.target.id()))
    return { ok: true, graph }
  } catch (error) {
    logFailure('Could not draw the graph.', error)
    return { ok: false }
  }
}

function toElements(model: GraphModel): cytoscape.ElementDefinition[] {
  return [
    ...model.nodes.map((node) => ({ data: { id: node.id, label: node.label } })),
    ...model.edges.map((edge) => ({ data: { id: `${edge.from}>${edge.to}`, source: edge.from, target: edge.to } })),
  ]
}

// The canvas cannot read CSS, so the page's text colour is passed in and light and dark both work.
function styleFor(colour: string): cytoscape.StylesheetJson {
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        color: colour,
        'font-size': 11,
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'text-wrap': 'ellipsis',
        'text-max-width': '120px',
        'background-color': colour,
        'background-opacity': 0.15,
        'border-width': 1,
        'border-color': colour,
      },
    },
    { selector: 'edge', style: { width: 1, 'line-color': colour, opacity: 0.5 } },
  ]
}
