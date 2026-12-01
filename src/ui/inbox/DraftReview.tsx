import { useId } from 'react'
import type { Draft } from '../../notes'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { SafeLink } from '../SafeLink'
import { useDraftForm } from './useDraftForm'

// Everything here is plain text in form fields or JSX text, never HTML (D-14).
export function DraftReview({ draft }: { draft: Draft }) {
  const { values, setField, error, keep, discard } = useDraftForm(draft)
  const imageUrl = useAttachmentUrl(draft.attachmentId)

  return (
    <section aria-labelledby="review-heading">
      <h2 id="review-heading">Review draft</h2>
      <div className="review">
        {imageUrl ? <img className="screenshot" src={imageUrl} alt="Uploaded screenshot" /> : <p>Loading image…</p>}
        <div className="fields">
          <TextField label="Title" value={values.title} onChange={(value) => setField('title', value)} />
          <TextField label="Text" value={values.text} onChange={(value) => setField('text', value)} rows={6} />
          <OcrStatus draft={draft} />
          <TextField label="Tags" value={values.tags} onChange={(value) => setField('tags', value)} hint="Separated by commas" />
          <TextField label="URLs" value={values.urls} onChange={(value) => setField('urls', value)} rows={2} hint="One per line, http or https" />
          <LinkList urlsText={values.urls} />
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

// What OCR is doing or found, in words (R-002, wireframe 1). It describes the reading, not the box:
// the reviewer may have typed their own text since.
function OcrStatus({ draft }: { draft: Draft }) {
  const message = ocrMessage(draft)
  return message ? <p role="status" className="hint">{message}</p> : null
}

function ocrMessage(draft: Draft): string | undefined {
  if (draft.ocrStatus === 'pending') return 'Reading text…'
  if (draft.ocrStatus === 'failed') return 'The text could not be read. You can type it in and still keep this.'
  return draft.ocrText === '' ? 'No text found' : undefined
}

// The addresses in the URLs field as clickable links. Each is a link only if it is a safe http(s)
// address; anything else stays plain text (M-7).
function LinkList({ urlsText }: { urlsText: string }) {
  const urls = urlsText.split('\n').map((line) => line.trim()).filter(Boolean)
  if (urls.length === 0) return null
  return (
    <ul className="urls" aria-label="Links">
      {urls.map((url, index) => (
        <li key={`${index}-${url}`}>
          <SafeLink url={url} />
        </li>
      ))}
    </ul>
  )
}

type TextFieldProps = { label: string; value: string; onChange: (value: string) => void; rows?: number; hint?: string }

// A labelled input, or a textarea when `rows` is given. The label names the field by `htmlFor`
// rather than wrapping it: a textarea's contents would otherwise become part of the label's text.
function TextField({ label, value, onChange, rows, hint }: TextFieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {rows ? (
        <textarea id={id} value={value} rows={rows} aria-describedby={hintId} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} type="text" value={value} aria-describedby={hintId} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
    </div>
  )
}
