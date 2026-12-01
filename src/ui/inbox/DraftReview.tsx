import type { Draft } from '../../notes'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { type DraftValues, useDraftForm } from './useDraftForm'

// Everything here is plain text in form fields or JSX text, never HTML (D-14).
export function DraftReview({ draft }: { draft: Draft }) {
  const { values, setValues, error, keep, discard } = useDraftForm(draft)
  const imageUrl = useAttachmentUrl(draft.attachmentId)
  const set = (field: keyof DraftValues) => (value: string) => setValues((current) => ({ ...current, [field]: value }))

  return (
    <section aria-labelledby="review-heading">
      <h2 id="review-heading">Review draft</h2>
      <div className="review">
        {imageUrl ? <img className="screenshot" src={imageUrl} alt="Uploaded screenshot" /> : <p>Loading image…</p>}
        <div className="fields">
          <TextField label="Title" value={values.title} onChange={set('title')} />
          <TextField label="Text" value={values.text} onChange={set('text')} rows={6} />
          <TextField label="Tags" value={values.tags} onChange={set('tags')} hint="Separated by commas" />
          <TextField label="URLs" value={values.urls} onChange={set('urls')} rows={2} hint="One per line, http or https" />
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="primary" onClick={keep}>
        Keep
      </button>
      <button type="button" onClick={discard}>
        Discard
      </button>
    </section>
  )
}

type TextFieldProps = { label: string; value: string; onChange: (value: string) => void; rows?: number; hint?: string }

// A labelled input, or a textarea when `rows` is given.
function TextField({ label, value, onChange, rows, hint }: TextFieldProps) {
  const hintId = hint ? `${label}-hint` : undefined
  return (
    <div className="field">
      <label>
        <span>{label}</span>
        {rows ? (
          <textarea value={value} rows={rows} aria-describedby={hintId} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input type="text" value={value} aria-describedby={hintId} onChange={(e) => onChange(e.target.value)} />
        )}
      </label>
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
    </div>
  )
}
