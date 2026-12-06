import { useState } from 'react'
import type { Citation, RepoAnswer, TraceStep } from '../../repos/answer'

// An answer as the user signed it off (prototype v5): a question about how something runs shows a
// call trace, numbered steps joined by the call that leads on, every step open at first (F4) and
// foldable to one line (F3); Collapse all / Expand all. Any other question shows its sources. All of
// it is text from Claude Code or the repo, rendered as text (ADR 0006).
export function RepoAnswerView({ question, answer }: { question: string; answer: RepoAnswer }) {
  return (
    <div className="repo-answer">
      <p className="hint">Q: {question}</p>
      {/* Security F-12: an answer can be steered by the repo's own text, so every one says what it is. */}
      <p className="repo-notice" role="note">
        AI-generated from retrieved chunks; verify before running anything
      </p>
      <p>{answer.summary}</p>
      {answer.steps.length > 0 ? <Trace steps={answer.steps} /> : <Sources sources={answer.sources} />}
    </div>
  )
}

function Trace({ steps }: { steps: TraceStep[] }) {
  const [open, setOpen] = useState(() => steps.map(() => true))
  const allOpen = open.every(Boolean)
  const setStep = (index: number, value: boolean) => setOpen((now) => now.map((was, i) => (i === index ? value : was)))
  return (
    <section aria-label="How control flows">
      <div className="repo-trace-tools">
        <h3>How control flows · {steps.length} steps</h3>
        <button type="button" onClick={() => setOpen(steps.map(() => !allOpen))}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      <ol className="repo-trace">
        {steps.map((step, index) => (
          <li key={index} data-step={index + 1}>
            <Step step={step} open={open[index] ?? true} onToggle={(value) => setStep(index, value)} />
            <Edge step={step} />
          </li>
        ))}
      </ol>
    </section>
  )
}

function Step({ step, open, onToggle }: { step: TraceStep; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <details className="repo-step" open={open} onToggle={(event) => event.currentTarget.open !== open && onToggle(event.currentTarget.open)}>
      <summary>
        <span className="repo-module">{step.module}</span> <span className="repo-function">{step.function}</span> <CiteChip cite={step.cite} />
      </summary>
      <p>{step.what}</p>
      <Code cite={step.cite} />
    </details>
  )
}

function Edge({ step }: { step: TraceStep }) {
  if (step.loopsBackTo > 0) return <p className="repo-edge repo-loop">↺ {step.next || `back to step ${step.loopsBackTo}`}</p>
  if (!step.next) return null
  return <p className="repo-edge">↓ {step.next}</p>
}

function Sources({ sources }: { sources: Citation[] }) {
  if (sources.length === 0) return null
  return (
    <section aria-label="Sources">
      <h3>Sources</h3>
      <ul className="repo-sources">
        {sources.map((cite, index) => (
          <li key={index}>
            <CiteChip cite={cite} />
            <Code cite={cite} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function CiteChip({ cite }: { cite: Citation }) {
  const where = `${cite.file}:${cite.lines}`
  if (cite.found) return <code className="repo-cite">{where}</code>
  // `found: false` means outside every chunk Claude was given (design, API contracts).
  return <code className="repo-cite repo-cite-missing" title="Claude cited lines it was not given">{where} (not in the chunks given)</code>
}

// The cited lines, taken by the helper from the chunk Claude was given; hidden until asked for, as in v5.
function Code({ cite }: { cite: Citation }) {
  const [shown, setShown] = useState(false)
  if (!cite.found || !cite.code) return null
  return (
    <>
      <button type="button" className="repo-show-code" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {shown ? 'Hide code' : 'Show code'}
      </button>
      {shown && <pre className="repo-code">{cite.code}</pre>}
    </>
  )
}
