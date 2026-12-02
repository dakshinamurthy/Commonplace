import { useId } from 'react'

type TextFieldProps = { label: string; value: string; onChange: (value: string) => void; rows?: number; hint?: string }

// A labelled input, or a textarea when `rows` is given. The label names the field by `htmlFor`
// rather than wrapping it: a textarea's contents would otherwise become part of the label's text.
export function TextField({ label, value, onChange, rows, hint }: TextFieldProps) {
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
