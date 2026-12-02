import { linksFrom, listNotes } from '../../notes'

export type GraphNode = { id: string; label: string; links: number }
export type GraphEdge = { from: string; to: string }
export type GraphModel = { nodes: GraphNode[]; edges: GraphEdge[] }

// The kept notes as nodes and the saved links as edges, read fresh from storage so a removed link
// is gone (D-10). `links` is how many links touch the note, in either direction. The label is the
// note's title, untrusted: it travels as data and is never turned into markup (D-14).
export async function readGraph(): Promise<GraphModel> {
  const notes = await listNotes()
  const targets = await Promise.all(notes.map((note) => linksFrom(note.id)))
  const edges = notes.flatMap((note, position) => (targets[position] ?? []).map((target) => ({ from: note.id, to: target.id })))
  const nodes = notes.map((note) => ({ id: note.id, label: note.title, links: countLinks(note.id, edges) }))
  return { nodes, edges }
}

function countLinks(id: string, edges: GraphEdge[]): number {
  return edges.filter((edge) => edge.from === id || edge.to === id).length
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

// "2 notes, 1 link": the line that tells keyboard and screen-reader users what the canvas shows.
export function summarize(graph: GraphModel): string {
  return `${plural(graph.nodes.length, 'note')}, ${plural(graph.edges.length, 'link')}`
}
