import type { Classification } from '../../notes'

// The draft's classification under Text, in the spec's words (R-002). A draft from before
// classification has none and shows nothing. Not classified is an alert: the user may act on it.
const SENTENCES: Record<Exclude<Classification, 'not-classified'>, string> = {
  waiting: 'Waiting to classify. You can edit and keep this draft meanwhile.',
  classifying: 'Claude is classifying this image…',
  content: 'Claude classified this as content.',
  recipe: 'Claude classified this as a recipe: steps to reach an outcome.',
  'prompt-set': 'Claude classified this as a prompt set.',
}

const NOT_CLASSIFIED = "Not classified: Claude couldn't classify this image. Retry, or keep it as a plain note."

// Retry sits on the Not classified line itself (prototype v1, variant A).
export function ClassificationLine({ classification, onRetry }: { classification: Classification | undefined; onRetry: () => void }) {
  if (!classification) return null
  if (classification === 'not-classified') {
    return (
      <p role="alert">
        {NOT_CLASSIFIED}{' '}
        <button type="button" className="link" onClick={onRetry}>
          Retry
        </button>
      </p>
    )
  }
  return (
    <p role="status" className="hint">
      {SENTENCES[classification]}
    </p>
  )
}
