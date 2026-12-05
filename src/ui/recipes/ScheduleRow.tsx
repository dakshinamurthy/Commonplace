import { useState } from 'react'
import { clearSchedule, setSchedule } from '../../recipes/api'
import type { Recipe } from '../../recipes/recipe'
import { DAY_NAMES, describeSchedule, type Schedule, suggestSchedule, WEEK_ORDER } from '../../recipes/schedule'
import { logFailure } from '../logFailure'

// The card's Schedule row (spec R-008, technical-design.md D-16): weekday chips and a time,
// prefilled from Claude Code's text, off until the user presses Turn on.
export function ScheduleRow({ recipe }: { recipe: Recipe }) {
  const [draft, setDraft] = useState<Schedule>(recipe.schedule ?? suggestSchedule(recipe.pipeline.schedule))
  const [on, setOn] = useState(recipe.schedule !== undefined)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  const save = (turnOn: boolean) => {
    setSaving(true)
    setError(undefined)
    const saved = turnOn ? setSchedule(recipe.id, draft) : clearSchedule(recipe.id)
    saved.then(
      () => setOn(turnOn),
      (failure: unknown) => {
        logFailure('Could not change the recipe schedule.', failure)
        setError(failure instanceof Error ? failure.message : String(failure))
      },
    ).finally(() => setSaving(false))
  }
  const toggle = (day: number) =>
    setDraft((current) => ({ ...current, days: current.days.includes(day) ? current.days.filter((d) => d !== day) : [...current.days, day].sort((a, b) => a - b) }))

  return (
    <ScheduleView
      draft={draft}
      on={on}
      saving={saving}
      error={error}
      onToggle={toggle}
      onTime={(time) => setDraft((current) => ({ ...current, time }))}
      onTurnOn={() => save(true)}
      onTurnOff={() => save(false)}
    />
  )
}

export interface ScheduleViewProps {
  draft: Schedule
  on: boolean
  saving: boolean
  error?: string
  onToggle: (day: number) => void
  onTime: (time: string) => void
  onTurnOn: () => void
  onTurnOff: () => void
}

// The row as markup only, so each state can be checked without a browser (TC-026). While a schedule
// is on, the days and time are locked: Turn off first to change them.
export function ScheduleView({ draft, on, saving, error, onToggle, onTime, onTurnOn, onTurnOff }: ScheduleViewProps) {
  const locked = on || saving
  return (
    <fieldset className="recipe-schedule">
      <legend>Schedule</legend>
      <div className="recipe-schedule-days" role="group" aria-label="Days">
        {WEEK_ORDER.map((day) => (
          <button key={day} type="button" className="chip" aria-pressed={draft.days.includes(day)} aria-label={DAY_NAMES[day]} disabled={locked} onClick={() => onToggle(day)}>
            {DAY_NAMES[day]?.slice(0, 3)}
          </button>
        ))}
      </div>
      <label>
        Time <input type="time" value={draft.time} disabled={locked} onChange={(event) => onTime(event.target.value)} />
      </label>
      {saving ? <p role="status">Saving…</p> : <p>{on ? describeSchedule(draft) : 'Off'}</p>}
      {on ? (
        <button type="button" disabled={saving} onClick={onTurnOff}>Turn off</button>
      ) : (
        <button type="button" className="primary" disabled={saving || draft.days.length === 0 || !draft.time} onClick={onTurnOn}>Turn on</button>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}
