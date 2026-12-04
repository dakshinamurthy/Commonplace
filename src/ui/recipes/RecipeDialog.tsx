import { useEffect, useRef, useState } from 'react'
import { makePipeline, type Source } from '../../recipes/api'
import type { Pipeline } from '../../recipes/pipeline'
import { readAsDataUrl } from '../../recipes/documents'
import { saveRecipe } from '../../recipes/recipe'
import { DocumentField } from './DocumentField'
import { routeHash } from '../routes'
import { PipelineView } from './PipelineView'
import { notifyRecipesChanged } from './useRecipes'

// + New › Recipe: type the steps or upload a picture of them; Claude Code turns them into pipes.
// The user answers what the recipe needs once (D5) and saves it as a widget on the Recipes tab (D3).
export function RecipeDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pipeline, setPipeline] = useState<Pipeline>()

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="recipe-dialog-title" onClose={onClose} className="dialog dialog-wide">
      <h2 id="recipe-dialog-title">New recipe</h2>
      {pipeline ? <Review pipeline={pipeline} onClose={onClose} /> : <Describe onPipeline={setPipeline} onClose={onClose} />}
    </dialog>
  )
}

function Describe({ onPipeline, onClose }: { onPipeline: (p: Pipeline) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function make(source: Source) {
    setBusy(true)
    setError(undefined)
    try {
      onPipeline(await makePipeline(source))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="field">
        <label htmlFor="recipe-steps">Steps</label>
        <textarea id="recipe-steps" rows={5} value={text} autoFocus placeholder="Every Monday, read new Data Analyst ads on Naukri, rank the skills they ask for, and update my profile skills." onChange={(event) => setText(event.target.value)} />
        <span className="hint">Or upload a screenshot of the steps.</span>
      </div>
      <div className="field">
        <label htmlFor="recipe-image">Picture of the steps</label>
        <input id="recipe-image" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => void readImage(event.target.files?.[0], make)} />
      </div>
      {busy && <p role="status">Claude Code is reading the steps…</p>}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={!text.trim() || busy} onClick={() => void make({ text })}>Make pipeline</button>
      </div>
    </>
  )
}

function Review({ pipeline, onClose }: { pipeline: Pipeline; onClose: () => void }) {
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const answered = pipeline.inputs.every((input) => inputs[input.name]?.trim())

  async function save() {
    await saveRecipe(pipeline, inputs)
    notifyRecipesChanged()
    window.location.hash = routeHash({ screen: 'recipes' })
    onClose()
  }

  return (
    <>
      <h3>{pipeline.title}</h3>
      <p>{pipeline.summary}</p>
      {pipeline.schedule && <p className="hint">{pipeline.schedule} — runs when you press Run.</p>}
      <PipelineView pipeline={pipeline} />
      {pipeline.inputs.map((input, index) => {
        const id = `recipe-input-${index}`
        const set = (value: string) => setInputs((now) => ({ ...now, [input.name]: value }))
        if (input.kind === 'file') return <DocumentField key={input.name} id={id} input={input} onReady={set} />
        return (
          <div className="field" key={input.name}>
            <label htmlFor={id}>{input.question}</label>
            <input id={id} value={inputs[input.name] ?? ''} onChange={(event) => set(event.target.value)} />
          </div>
        )
      })}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={!answered} onClick={() => void save()}>Save as widget</button>
      </div>
    </>
  )
}

async function readImage(file: File | undefined, make: (source: Source) => Promise<void>) {
  if (file) await make({ image: await readAsDataUrl(file) })
}
