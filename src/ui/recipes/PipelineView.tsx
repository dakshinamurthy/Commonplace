import type { Pipeline, Step } from '../../recipes/pipeline'
import { Icon } from '../Icon'

export const KIND_LABEL = { automatic: '', asks: 'Asks you first', you: 'You do this', prompt: 'Asks Claude' } as const

// Prototype v5: pipes joined end to end. Each joint says what flows into the next pipe; a hand marks
// a step that waits for a yes, a person a step only the user can do, arrows a step that repeats.
// `current` highlights the pipe a run is on.
// `found` holds each finished step's own account (what it used, did and found), shown under its pipe
// so the user can check every step, not only the last.
export function PipelineView({ pipeline, current, found = [] }: { pipeline: Pipeline; current?: number; found?: string[] }) {
  return (
    <ol className={found.length > 0 ? "pipeline pipeline-with-output" : "pipeline"} aria-label="Steps">
      {pipeline.steps.map((step, index) => (
        <li key={index} className={`pipe pipe-${step.kind}`} aria-current={index === current ? 'step' : undefined}>
          <PipeBody step={step} />
          {found[index] !== undefined && <StepOutput verb={step.verb} text={found[index]} />}
          {jointText(step) && index < pipeline.steps.length - 1 && <span className="joint">{jointText(step)}</span>}
        </li>
      ))}
    </ol>
  )
}

// A prompt pipe passes nothing on, whatever its `passes` says (D-13, D-30).
export function jointText(step: Step): string {
  return step.kind === 'prompt' ? 'nothing passed on' : step.passes
}

export function StepOutput({ verb, text }: { verb: string; text: string }) {
  return (
    <details className="step-output" open>
      <summary>What "{verb}" found</summary>
      <p>{text}</p>
    </details>
  )
}

function PipeBody({ step }: { step: Step }) {
  return (
    <div className="pipe-body">
      <PipeContent step={step} />
    </div>
  )
}

// A pipe's label, sentence and kind; the card's editor shows the same inside a button.
export function PipeContent({ step }: { step: Step }) {
  return (
    <>
      <strong className="pipe-verb">
        {step.kind === 'asks' && <Icon name="hand" />}
        {step.kind === 'you' && <Icon name="user" />}
        {step.kind === 'prompt' && <Icon name="messageSquare" />}
        {step.repeats && <Icon name="repeat" />}
        {step.verb}
      </strong>
      <span className="pipe-does">{step.does}</span>
      {KIND_LABEL[step.kind] && <span className="pipe-kind">{KIND_LABEL[step.kind]}</span>}
    </>
  )
}
