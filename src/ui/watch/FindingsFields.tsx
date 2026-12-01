import { SelectField } from '../SelectField'
import { TextField } from '../TextField'
import { ClaimsFields } from './ClaimsFields'
import type { useWorthWatching } from './useWorthWatching'

type Form = ReturnType<typeof useWorthWatching>

const REVIEWED = [
  { value: 'metadata', label: 'Metadata' },
  { value: 'transcript', label: 'Transcript' },
  { value: 'footage', label: 'Footage' },
]
const ADDED_VALUE = [
  { value: '', label: 'Not rated' },
  { value: 'low', label: 'Low' },
  { value: 'high', label: 'High' },
]

// The findings the reviewer enters (R-011). Times are typed as mm:ss; `notes` checks them.
export function FindingsFields({ form }: { form: Form }) {
  const { values, setField } = form
  return (
    <div className="fields">
      <TextField label="Goal" value={values.goal} onChange={(value) => setField('goal', value)} />
      <SelectField label="Reviewed" value={values.reviewed} options={REVIEWED} onChange={(value) => setField('reviewed', value)} />
      <TextField label="Segment start" value={values.segmentStart} onChange={(value) => setField('segmentStart', value)} hint="mm:ss, for example 10:38" />
      <TextField label="Segment end" value={values.segmentEnd} onChange={(value) => setField('segmentEnd', value)} hint="mm:ss, for example 16:40" />
      <TextField label="Reference URL" value={values.referenceUrl} onChange={(value) => setField('referenceUrl', value)} hint="A source you checked, http or https" />
      <TextField label="What it supports" value={values.referenceSupports} onChange={(value) => setField('referenceSupports', value)} />
      <SelectField label="Added value" value={values.addedValue} options={ADDED_VALUE} onChange={(value) => setField('addedValue', value)} />
      <div className="field">
        <label>
          <input type="checkbox" checked={values.offGoal} onChange={(e) => setField('offGoal', e.target.checked)} /> Off-goal
        </label>
      </div>
      <ClaimsFields form={form} />
    </div>
  )
}
