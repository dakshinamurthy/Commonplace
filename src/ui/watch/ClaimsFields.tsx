import { SelectField } from '../SelectField'
import { TextField } from '../TextField'
import type { useWorthWatching } from './useWorthWatching'

const STATUSES = [
  { value: 'supported', label: 'Supported' },
  { value: 'contradicted', label: 'Contradicted' },
  { value: 'unverified', label: 'Unverified' },
]

// The claims the reviewer noted (R-013). The status is the reviewer's own judgement; no rule sets it (D-20).
export function ClaimsFields({ form }: { form: ReturnType<typeof useWorthWatching> }) {
  return (
    <fieldset>
      <legend>Claims</legend>
      {form.values.claims.map((claim, index) => (
        // The rows have no identity apart from their place in the list, so the place is the key.
        <div className="claim" key={index}>
          <TextField label={`Claim ${index + 1} text`} value={claim.text} onChange={(value) => form.changeClaim(index, 'text', value)} />
          <TextField label={`Claim ${index + 1} timestamp`} value={claim.timestamp} onChange={(value) => form.changeClaim(index, 'timestamp', value)} hint="mm:ss" />
          <SelectField label={`Claim ${index + 1} status`} value={claim.status} options={STATUSES} onChange={(value) => form.changeClaim(index, 'status', value)} />
          <button type="button" onClick={() => form.removeClaim(index)}>
            Remove claim {index + 1}
          </button>
        </div>
      ))}
      <button type="button" onClick={form.addClaim}>
        Add claim
      </button>
    </fieldset>
  )
}
