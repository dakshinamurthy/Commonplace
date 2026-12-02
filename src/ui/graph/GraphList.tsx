import { type GraphModel, plural, summarize } from './graphModel'

type GraphListProps = { graph: GraphModel; onOpen: (noteId: string) => void }

// Wireframe 3, "Notes in the graph": every note as a button with its link count, for keyboard and
// screen-reader users and for E2E-015 (Q-P2). Titles are untrusted, so they are rendered as text.
export function GraphList({ graph, onOpen }: GraphListProps) {
  return (
    <section className="box" aria-labelledby="graph-list-heading">
      <h2 id="graph-list-heading">Notes in the graph</h2>
      <p className="hint">{summarize(graph)}</p>
      <ul className="graph-list" aria-label="Notes in the graph">
        {graph.nodes.map((node) => (
          <li key={node.id}>
            <button type="button" onClick={() => onOpen(node.id)}>
              {node.label} · {plural(node.links, 'link')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
