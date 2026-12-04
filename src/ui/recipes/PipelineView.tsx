import type { Pipeline, Step } from '../../recipes/pipeline'
import { Icon } from '../Icon'

const KIND_LABEL = { automatic: '', asks: 'Asks you first', you: 'You do this' } as const

// Prototype v5: pipes joined end to end. Each joint says what flows into the next pipe; a hand marks
// a step that waits for a yes, a person a step only the user can do, arrows a step that repeats.
// `current` highlights the pipe a run is on.
export function PipelineView({ pipeline, current }: { pipeline: Pipeline; current?: number }) {
  return (
    <ol className="pipeline" aria-label="Steps">
      {pipeline.steps.map((step, index) => (
        <li key={index} className={`pipe pipe-${step.kind}`} aria-current={index === current ? 'step' : undefined}>
          <PipeBody step={step} />
          {step.passes && index < pipeline.steps.length - 1 && <span className="joint">{step.passes}</span>}
        </li>
      ))}
    </ol>
  )
}

function PipeBody({ step }: { step: Step }) {
  return (
    <div className="pipe-body">
      <strong className="pipe-verb">
        {step.kind === 'asks' && <Icon name="hand" />}
        {step.kind === 'you' && <Icon name="user" />}
        {step.repeats && <Icon name="repeat" />}
        {step.verb}
      </strong>
      <span className="pipe-does">{step.does}</span>
      {KIND_LABEL[step.kind] && <span className="pipe-kind">{KIND_LABEL[step.kind]}</span>}
    </div>
  )
}
