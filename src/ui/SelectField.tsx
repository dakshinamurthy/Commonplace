import { useId } from 'react'

type SelectFieldProps = { label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void }

// A labelled drop-down. The label names it by `htmlFor`, like `TextField`.
export function SelectField({ label, value, options, onChange }: SelectFieldProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
