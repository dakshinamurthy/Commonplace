import { useEffect, useState } from 'react'
import { logFailure } from '../logFailure'
import { type GraphModel, readGraph } from './graphModel'

export type GraphState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; graph: GraphModel }

// Reads the notes and links each time the Graph opens, so a link removed on a note is gone here.
export function useGraph(): GraphState {
  const [state, setState] = useState<GraphState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    readGraph().then(
      (graph) => !cancelled && setState({ status: 'ready', graph }),
      (error: unknown) => {
        logFailure('Could not read the graph.', error)
        if (!cancelled) setState({ status: 'error' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  return state
}
