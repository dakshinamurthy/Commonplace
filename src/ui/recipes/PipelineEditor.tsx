import { type KeyboardEvent, useEffect, useId, useRef } from 'react'
import { MAX_STEPS, type Step, type StepKind } from '../../recipes/pipeline'
import type { Recipe } from '../../recipes/recipe'
import { jointText, KIND_LABEL, PipeContent, StepOutput } from './PipelineView'
import { type EditError, type EditableField, type Editing, usePipeEditor } from './usePipeEditor'

const KIND_CHIPS: [StepKind, string][] = [
  ['automatic', 'Automatic'],
  ['asks', 'Asks you first'],
  ['you', 'You do this'],
  ['prompt', 'Prompt'],
]

// A saved recipe's pipes, each a button that opens an editor where it sits; + after each pipe inserts
// one, and Remove has one-level Undo (spec R-006, R-007; prototype F26, F27, F29). The card shows the
// read-only PipelineView instead while a run is going.
export function PipelineEditor({ recipe, found = [] }: { recipe: Recipe; found?: string[] }) {
  const edit = usePipeEditor(recipe)
  const { steps } = edit.pipeline
  const saved = edit.editing?.isNew ? steps.length - 1 : steps.length // pipes in the saved pipeline
  return (
    <>
      <ol className={found.length > 0 ? 'pipeline pipeline-with-output' : 'pipeline'} aria-label="Steps">
        {steps.map((step, index) => (
          <li key={index} className={`pipe pipe-${step.kind}`}>
            {edit.editing?.index === index ? <OpenPipe edit={edit} saved={saved} /> : <PipeButton step={step} index={index} count={steps.length} buttonRef={(button) => void (edit.buttons.current[index] = button)} onOpen={() => edit.open(index)} onKeyDown={(event) => edit.keys(event, index)} />}
            {found[index] !== undefined && <StepOutput verb={step.verb} text={found[index]} />}
            {jointText(step) && index < steps.length - 1 && <span className="joint">{jointText(step)}</span>}
            {!edit.editing?.isNew && steps.length < MAX_STEPS && (
              <button type="button" className="pipe-insert" aria-label={`Insert a pipe after ${step.verb}`} onClick={() => edit.insertAfter(index)}>+</button>
            )}
          </li>
        ))}
      </ol>
      {edit.removed && <UndoBar verb={edit.removed.verb} onUndo={() => edit.removed && edit.undo(edit.removed)} />}
      {edit.error && !edit.editing && <p role="alert">{edit.error.message}</p>}
    </>
  )
}

// The open pipe's editor, wired to the card's edit state. `saved` is how many pipes are saved.
function OpenPipe({ edit, saved }: { edit: ReturnType<typeof usePipeEditor>; saved: number }) {
  const { index, draft, isNew } = edit.editing as Editing
  const allowed = { earlier: !isNew && index > 0, later: !isNew && index < saved - 1, remove: isNew || saved > 1 }
  return (
    <PipeForm
      draft={draft}
      error={edit.error}
      saving={edit.saving}
      allowed={allowed}
      onChange={edit.change}
      onSubmit={() => void edit.submit()}
      onCancel={edit.cancel}
      onMove={(by) => edit.move(index, by)}
      onRemove={() => (isNew ? edit.cancel() : void edit.remove(index))}
    />
  )
}

// One-level Undo after Remove, until the next change (R-007).
export function UndoBar({ verb, onUndo }: { verb: string; onUndo: () => void }) {
  return (
    <p className="recipe-undo" role="status">
      Removed “{verb}”. <button type="button" onClick={onUndo}>Undo</button>
    </p>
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
  allowed: { earlier: boolean; later: boolean; remove: boolean }
  onChange: (changes: Partial<Step>) => void
  onSubmit: () => void
  onCancel: () => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
}

// The open pipe. Enter in a field or Done saves; Escape closes without saving. ← Earlier, Later →
// and Remove act on the pipe as saved and save at once.
export function PipeForm({ draft, error, saving, allowed, onChange, onSubmit, onCancel, onMove, onRemove }: PipeFormProps) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  // A refused field takes focus, so the user lands on what to fix (UF-009).
  useEffect(() => {
    if (error?.field) document.getElementById(`${id}-${error.field}`)?.focus()
  }, [error, id])
  // A move disables every button while it saves, and Later → stays disabled once the pipe is last;
  // focus left on a disabled button gets no keys, so it goes to the label.
  useEffect(() => {
    const active = document.activeElement
    if (!saving && active instanceof HTMLButtonElement && active.disabled && form.current?.contains(active)) document.getElementById(`${id}-verb`)?.focus()
  })
  const field = (name: EditableField) => ({ id: `${id}-${name}`, ...(error?.field === name ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {}) })
  const message = (name: EditableField) => error?.field === name && <p id={`${id}-error`} role="alert" className="field-error">{error.message}</p>
  return (
    <form className="pipe-body pipe-form" aria-label={`Edit ${draft.verb || 'pipe'}`} onSubmit={(event) => (event.preventDefault(), onSubmit())} ref={form} onKeyDown={(event) => event.key === 'Escape' && !saving && onCancel()}>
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
      <FormActions saving={saving} allowed={allowed} onMove={onMove} onRemove={onRemove} />
      <button type="submit" className="primary" disabled={saving}>Done</button>
    </form>
  )
}

function FormActions({ saving, allowed, onMove, onRemove }: Pick<PipeFormProps, 'saving' | 'allowed' | 'onMove' | 'onRemove'>) {
  return (
    <div className="pipe-form-actions">
      <button type="button" disabled={saving || !allowed.earlier || undefined} onClick={() => onMove(-1)}>← Earlier</button>
      <button type="button" disabled={saving || !allowed.later || undefined} onClick={() => onMove(1)}>Later →</button>
      <button type="button" disabled={saving || !allowed.remove || undefined} onClick={onRemove}>Remove</button>
    </div>
  )
}
