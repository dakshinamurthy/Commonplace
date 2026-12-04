import { useEffect, useRef, useState } from 'react'
import { findDocument, saveDocument } from '../../recipes/api'
import { DOCUMENT_TYPES, readDocument } from '../../recipes/documents'
import type { RecipeInput } from '../../recipes/pipeline'
import { logFailure } from '../logFailure'

type State = { status: 'looking' } | { status: 'missing' } | { status: 'saved'; fileName: string; reused: boolean }

// A document a recipe needs (a resume): an upload button, or, when one is already kept on this
// computer, says so and offers to replace it. `onReady` gets the file's name once there is one.
export function DocumentField({ id, input, onReady }: { id: string; input: RecipeInput; onReady: (fileName: string) => void }) {
  const [state, setState] = useState<State>({ status: 'looking' })
  const [error, setError] = useState<string>()
  useSavedDocument(input.name, setState, onReady)

  async function upload(file: File | undefined) {
    if (!file) return
    if (!DOCUMENT_TYPES.includes(file.type) && !file.name.endsWith('.md')) return setError('Choose a PDF, text or Markdown file.')
    setError(undefined)
    const saved = await saveDocument(input.name, file.name, await readDocument(file))
    setState({ status: 'saved', fileName: saved.fileName, reused: false })
    onReady(saved.fileName)
  }

  return (
    <div className="field">
      <label htmlFor={id}>{state.status === 'saved' ? `Replace ${input.name.toLowerCase()}` : input.question}</label>
      {state.status === 'saved' && (
        <p role="status" className="document-saved">
          {state.reused ? `Already have your ${input.name.toLowerCase()}: ${state.fileName}. The recipe will use it.` : `Saved ${state.fileName}.`}
        </p>
      )}
      <input id={id} type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" onChange={(event) => void upload(event.target.files?.[0])} />
      <span className="hint">PDF, text or Markdown. Kept on this computer in ~/.commonplace, and given to the recipe's steps when it runs.</span>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

// Looks once per input for a document already kept on this computer, and reports it as ready.
function useSavedDocument(name: string, setState: (state: State) => void, onReady: (fileName: string) => void) {
  // The parent passes a new function each render; the lookup should run once per input, not again.
  const ready = useRef(onReady)
  ready.current = onReady
  useEffect(() => {
    findDocument(name).then(
      (saved) => {
        setState(saved ? { status: 'saved', fileName: saved.fileName, reused: true } : { status: 'missing' })
        if (saved) ready.current(saved.fileName)
      },
      (failure: unknown) => {
        logFailure('Could not look for a saved document.', failure)
        setState({ status: 'missing' })
      },
    )
  }, [name, setState])
}
