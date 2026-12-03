import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startTestStore } from '../../notes/testStore'
import { summarize } from './graphModel'

// Fresh copies of `notes` and the graph reader on a fresh store, so each test starts empty
// without reaching into the notes module's files.
let notes: typeof import('../../notes')
let readGraph: typeof import('./graphModel').readGraph

// A kept note, made the way the app makes one; returns its id.
async function keepNote(title: string): Promise<string> {
  const { keepDraft, saveDraft } = notes
  const attachment = { id: `a-${title}`, data: new Blob(['png']), mime: 'image/png' as const }
  await saveDraft({ id: `d-${title}`, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T10:00:00.000Z' }, attachment)
  const kept = await keepDraft(`d-${title}`, { title, text: '', tags: [], urls: [] })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

let stopStore: () => Promise<void>

afterEach(() => stopStore())

beforeEach(async () => {
  stopStore = await startTestStore()
  vi.resetModules()
  notes = await import('../../notes')
  ;({ readGraph } = await import('./graphModel'))
})

// TC-015 (R-008): the graph is the kept notes as nodes and the saved links as edges.
describe('readGraph', () => {
  it('has a node per note and an edge per saved link, counting links on both ends', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')
    const c = await keepNote('Note C')
    await notes.addLink(a, b, 'Shared tag: ai-coding')

    const graph = await readGraph()

    expect(graph.nodes.map((node) => [node.label, node.links]).sort()).toEqual([
      ['Note A', 1],
      ['Note B', 1],
      ['Note C', 0],
    ])
    expect(graph.edges).toEqual([{ from: a, to: b }])
    expect(graph.nodes.map((node) => node.id)).toContain(c)
  })

  it('counts a link once when two notes link to each other', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')
    await notes.addLink(a, b, 'one way')
    await notes.addLink(b, a, 'the other way')

    const graph = await readGraph()

    expect(graph.edges).toHaveLength(2)
    expect(graph.nodes.every((node) => node.links === 2)).toBe(true)
  })

  it('drops the edge when its link is removed', async () => {
    const a = await keepNote('Note A')
    const b = await keepNote('Note B')
    await notes.addLink(a, b, 'Shared tag: ai-coding')
    await notes.removeLink(a, b)

    const graph = await readGraph()

    expect(graph.edges).toEqual([])
    expect(graph.nodes.map((node) => node.links)).toEqual([0, 0])
  })

  it('is empty when there are no notes', async () => {
    expect(await readGraph()).toEqual({ nodes: [], edges: [] })
  })
})

describe('summarize', () => {
  it('says "N notes, M links" with the singular for one', () => {
    const node = (id: string) => ({ id, label: id, links: 0 })
    expect(summarize({ nodes: [node('a'), node('b')], edges: [{ from: 'a', to: 'b' }] })).toBe('2 notes, 1 link')
    expect(summarize({ nodes: [node('a')], edges: [] })).toBe('1 note, 0 links')
  })
})
