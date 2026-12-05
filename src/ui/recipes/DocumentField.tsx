import { useEffect, useRef, useState } from 'react'
import { findDocument, saveDocument } from '../../recipes/api'
import { DOCUMENT_TYPES, readDocument } from '../../recipes/documents'
import type { RecipeInput } from '../../recipes/pipeline'
import { logFailure } from '../logFailure'

type State = { status: 'looking' } | { status: 'missing' } | { status: 'saved'; fileName: string; reused: boolean }

interface DocumentFieldProps {
  id: string
  input: RecipeInput
  onReady: (fileName: string) => void
  onCancel: () => void
}

// A document a recipe needs (a resume). When one is already kept on this computer it says so and
// offers to replace it. When none is, a modal asks for it before anything else: the recipe can't run
// without it, and a plain field among the pipes was easy to miss (M-001, the user, 2026-12-05).
// `onReady` gets the file's name once there is one; `onCancel` drops the whole recipe.
export function DocumentField({ id, input, onReady, onCancel }: DocumentFieldProps) {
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

  if (state.status === 'missing') return <NeedsDocument id={id} input={input} error={error} onFile={upload} onCancel={onCancel} />
  return (
    <div className="field">
      <label htmlFor={id}>{state.status === 'saved' ? `Replace ${input.name.toLowerCase()}` : input.question}</label>
      {state.status === 'saved' && (
        <p role="status" className="document-saved">
          {state.reused ? `Already have your ${input.name.toLowerCase()}: ${state.fileName}. The recipe will use it.` : `Saved ${state.fileName}.`}
        </p>
      )}
      <DocumentInput id={id} onFile={upload} />
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

const ACCEPT = '.pdf,.txt,.md,application/pdf,text/plain,text/markdown'

function DocumentInput({ id, onFile }: { id: string; onFile: (file: File | undefined) => Promise<void> }) {
  return (
    <>
      <input id={id} type="file" accept={ACCEPT} onChange={(event) => void onFile(event.target.files?.[0])} />
      <span className="hint">PDF, text or Markdown. Kept on this computer in ~/.commonplace, and given to the recipe's steps when it runs.</span>
    </>
  )
}

interface NeedsDocumentProps {
  id: string
  input: RecipeInput
  error: string | undefined
  onFile: (file: File | undefined) => Promise<void>
  onCancel: () => void
}

// Modal over the new-recipe dialog: upload the document or cancel the recipe; Escape cancels too.
function NeedsDocument({ id, input, error, onFile, onCancel }: NeedsDocumentProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  const name = input.name.toLowerCase()
  return (
    <dialog ref={dialog} aria-labelledby={`${id}-title`} className="dialog needs-document" onCancel={(event) => { event.preventDefault(); onCancel() }}>
      <h2 id={`${id}-title`}>This recipe needs your {name}</h2>
      <p>It can't run without it. Upload it once; later recipes will use the same file.</p>
      <div className="field">
        <label htmlFor={id}>{input.question}</label>
        <DocumentInput id={id} onFile={onFile} />
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="dialog-actions">
        <button type="button" onClick={onCancel}>Cancel recipe</button>
      </div>
    </dialog>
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
