import { type KeyboardEvent, useEffect, useId } from 'react'
import type { Step, StepKind } from '../../recipes/pipeline'
import type { Recipe } from '../../recipes/recipe'
import { KIND_LABEL, PipeContent, StepOutput } from './PipelineView'
import { type EditError, type EditableField, usePipeEditor } from './usePipeEditor'

const KIND_CHIPS: [StepKind, string][] = [
  ['automatic', 'Automatic'],
  ['asks', 'Asks you first'],
  ['you', 'You do this'],
]

// A saved recipe's pipes, each a button that opens an editor where it sits (spec R-006; prototype
// F26, F29). The card shows the read-only PipelineView instead while a run is going.
export function PipelineEditor({ recipe, found = [] }: { recipe: Recipe; found?: string[] }) {
  const edit = usePipeEditor(recipe)
  const { steps } = edit.pipeline
  return (
    <ol className={found.length > 0 ? 'pipeline pipeline-with-output' : 'pipeline'} aria-label="Steps">
      {steps.map((step, index) => (
        <li key={index} className={`pipe pipe-${step.kind}`}>
          {edit.open === index && edit.draft ? (
            <PipeForm draft={edit.draft} error={edit.error} saving={edit.saving} onChange={edit.change} onSubmit={() => void edit.submit()} onCancel={() => edit.close(index)} />
          ) : (
            <PipeButton
              step={step}
              index={index}
              count={steps.length}
              buttonRef={(button) => void (edit.buttons.current[index] = button)}
              onOpen={() => edit.openPipe(index)}
              onKeyDown={(event) => edit.walk(event, index)}
            />
          )}
          {found[index] !== undefined && <StepOutput verb={step.verb} text={found[index]} />}
          {step.passes && index < steps.length - 1 && <span className="joint">{step.passes}</span>}
        </li>
      ))}
    </ol>
  )
}

interface PipeButtonProps {
  step: Step
  index: number
  count: number
  buttonRef?: (button: HTMLButtonElement | null) => void
  onOpen: () => void
  onKeyDown: (event: KeyboardEvent) => void
}

// "Step 2 of 7: rank skills. Asks you first. Repeats." (F29); Enter or a click opens it.
export function PipeButton({ step, index, count, buttonRef, onOpen, onKeyDown }: PipeButtonProps) {
  const label = [`Step ${index + 1} of ${count}: ${step.verb}.`, KIND_LABEL[step.kind] && `${KIND_LABEL[step.kind]}.`, step.repeats && 'Repeats.'].filter(Boolean).join(' ')
  return (
    <button type="button" className="pipe-body pipe-button" aria-label={label} ref={buttonRef} onClick={onOpen} onKeyDown={onKeyDown}>
      <PipeContent step={step} />
    </button>
  )
}

export interface PipeFormProps {
  draft: Step
  error?: EditError
  saving: boolean
  onChange: (changes: Partial<Step>) => void
  onSubmit: () => void
  onCancel: () => void
}

// The open pipe. Enter in a field or Done saves; Escape closes without saving.
export function PipeForm({ draft, error, saving, onChange, onSubmit, onCancel }: PipeFormProps) {
  const id = useId()
  // A refused field takes focus, so the user lands on what to fix (UF-009).
  useEffect(() => {
    if (error?.field) document.getElementById(`${id}-${error.field}`)?.focus()
  }, [error, id])
  const field = (name: EditableField) => ({ id: `${id}-${name}`, ...(error?.field === name ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {}) })
  const message = (name: EditableField) => error?.field === name && <p id={`${id}-error`} role="alert" className="field-error">{error.message}</p>
  return (
    <form className="pipe-body pipe-form" aria-label={`Edit ${draft.verb || 'pipe'}`} onSubmit={(event) => (event.preventDefault(), onSubmit())} onKeyDown={(event) => event.key === 'Escape' && onCancel()}>
      <label>Pipe label<input type="text" value={draft.verb} autoFocus {...field('verb')} onChange={(event) => onChange({ verb: event.target.value })} /></label>
      {message('verb')}
      <label>What it does<input type="text" value={draft.does} {...field('does')} onChange={(event) => onChange({ does: event.target.value })} /></label>
      {message('does')}
      <div className="pipe-kinds" role="group" aria-label="Kind">
        {KIND_CHIPS.map(([kind, name]) => (
          <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => onChange({ kind })}>{name}</button>
        ))}
      </div>
      {draft.raisedBy && <p className="pipe-reason">Asks you first because it says “{draft.raisedBy}”.</p>}
      <label><input type="checkbox" checked={draft.repeats} {...field('repeats')} onChange={(event) => onChange({ repeats: event.target.checked })} />Repeats</label>
      <label>Passes on<input type="text" value={draft.passes} {...field('passes')} onChange={(event) => onChange({ passes: event.target.value })} /></label>
      {message('passes')}
      {error && !error.field && <p role="alert">{error.message}</p>}
      <button type="submit" className="primary" disabled={saving}>Done</button>
    </form>
  )
}
