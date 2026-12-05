import type { LastRun as LastRunType } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'

const OUTCOME = { done: 'Done', stopped: 'Stopped', failed: 'Failed' } as const

interface RunStatusProps {
  run: RunView
  steps: number
  onAnswer: (allow: boolean) => void
}

// A run in progress on its card: which step, or the question at an asking pipe.
export function RunStatus({ run, steps, onAnswer }: RunStatusProps) {
  if (run.status === 'running') return <p role="status">Running step {run.step + 1} of {steps}…</p>
  if (run.status === 'waiting') return <Ask run={run} onAnswer={onAnswer} />
  return null
}

// Informed Allow once (technical-design.md D-25, security F-4): the pipe's whole sentence, whether
// the run is a scheduled one, and the word that made it ask, from the run's own pipeline. The
// reason is the classifier's, never Claude Code's; the yes is for this one pipe.
export function Ask({ run, onAnswer }: Pick<RunStatusProps, 'run' | 'onAnswer'>) {
  const asking = run.asking ?? { verb: `step ${run.step + 1}`, does: '' }
  return (
    <div className="recipe-ask" role="group" aria-label="Waiting for you">
      {run.trigger === 'schedule' && <p className="recipe-ask-trigger">Scheduled run</p>}
      <p>
        Next: <strong>{asking.verb}</strong>. {asking.does}
      </p>
      {asking.raisedBy && <p>Marked as asking because it says “{asking.raisedBy}”.</p>}
      <div className="recipe-ask-actions">
        <button type="button" className="primary" onClick={() => onAnswer(true)}>
          Allow once: {asking.verb}
        </button>
        <button type="button" onClick={() => onAnswer(false)}>
          Stop
        </button>
      </div>
    </div>
  )
}

// The newest run that ended, and why when it didn't finish. Output is text, never markup.
export function LastRun({ lastRun }: { lastRun: LastRunType }) {
  return (
    <div className="recipe-result" role="region" aria-label="Result">
      <strong>{OUTCOME[lastRun.outcome]}</strong>
      {lastRun.reason && <p>{lastRun.reason}</p>}
      {lastRun.result && <p>{lastRun.result}</p>}
    </div>
  )
}
