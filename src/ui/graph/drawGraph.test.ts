import cytoscape from 'cytoscape'
import { describe, expect, it, vi } from 'vitest'
import { drawGraph } from './drawGraph'
import type { GraphModel } from './graphModel'

// No DOM under Vitest: the headless library below never touches the container.
const container = {} as HTMLElement
const HOSTILE = '<img src=x onerror=alert(1)>'
const model: GraphModel = {
  nodes: [
    { id: 'a', label: 'Note A', links: 1 },
    { id: 'b', label: HOSTILE, links: 1 },
  ],
  edges: [{ from: 'a', to: 'b' }],
}

// Cytoscape without a screen, so the real library runs under Vitest.
const headless = () => Promise.resolve({ default: (options: cytoscape.CytoscapeOptions) => cytoscape({ ...options, container: undefined, headless: true }) })

// TC-015 (R-008): a node per note, an edge per link, a tap on a node opens that note.
describe('drawGraph', () => {
  it('draws the nodes and edges, and a tap on a node opens its note', async () => {
    const open = vi.fn()
    const drawn = await drawGraph(container, model, { onOpen: open, colour: 'black', cancelled: () => false }, headless)
    if (!drawn.ok) throw new Error('graph did not draw')

    expect(drawn.graph.nodes()).toHaveLength(2)
    expect(drawn.graph.edges()).toHaveLength(1)
    drawn.graph.getElementById('b').emit('tap')
    expect(open).toHaveBeenCalledExactlyOnceWith('b')
  })

  it('keeps note text as data in the label, never as markup', async () => {
    const drawn = await drawGraph(container, model, { onOpen: vi.fn(), colour: 'black', cancelled: () => false }, headless)
    if (!drawn.ok) throw new Error('graph did not draw')

    expect(drawn.graph.getElementById('b').data('label')).toBe(HOSTILE)
  })

  // TC-040 (R-008), the part a test can reach: a library that fails to load or start is reported, not thrown.
  it('reports a library that fails to load', async () => {
    const drawn = await drawGraph(container, model, { onOpen: vi.fn(), colour: 'black', cancelled: () => false }, () => Promise.reject(new Error('chunk failed')))
    expect(drawn).toEqual({ ok: false })
  })

  it('reports a library that throws while drawing', async () => {
    const broken = () => Promise.resolve({ default: () => { throw new Error('no canvas') } })
    const drawn = await drawGraph(container, model, { onOpen: vi.fn(), colour: 'black', cancelled: () => false }, broken)
    expect(drawn).toEqual({ ok: false })
  })

  // A screen that closed (or, in development, mounted twice) while the library loaded must not leave
  // a second graph drawing into the same container.
  it('draws nothing when the screen was released while the library loaded', async () => {
    const create = vi.fn()
    const load = () => Promise.resolve({ default: create })

    const drawn = await drawGraph(container, model, { onOpen: vi.fn(), colour: 'black', cancelled: () => true }, load)

    expect(drawn).toEqual({ ok: false })
    expect(create).not.toHaveBeenCalled()
  })
})
