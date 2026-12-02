import { useState } from 'react'
import type { Note } from '../../notes'
import { StorageFull } from '../StorageFull'
import { FindingsFields } from './FindingsFields'
import { RulesBanner } from './RulesBanner'
import { useRules } from './useRules'
import { useWorthWatching } from './useWorthWatching'
import { Verdict } from './Verdict'

type WorthWatchingProps = { note: Note; onSaved: (saved: Note) => void }

// Wireframe 2, "Worth watching?": a button that opens the findings form and, after Classify, the
// verdict. The verdict is only ever the rules' reading of what the reviewer entered, and the
// panel says so (R-012). Everything typed or classified is shown as text (D-14).
export function WorthWatching({ note, onSaved }: WorthWatchingProps) {
  const [open, setOpen] = useState(false)
  return (
    <section className="box">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Worth watching?
      </button>
      {open && <Panel note={note} onSaved={onSaved} />}
    </section>
  )
}

function Panel({ note, onSaved }: WorthWatchingProps) {
  const rules = useRules()
  const form = useWorthWatching(note, rules, onSaved)
  return (
    <div className="worth">
      <p className="label">Based on your findings</p>
      <div className="review">
        <div>
          <FindingsFields form={form} />
          {rules.error && <p role="alert">{rules.error}</p>}
          {form.error && <p role="alert">{form.error}</p>}
          {form.storageFull && <StorageFull />}
          <button type="button" className="primary" onClick={form.run}>
            Classify
          </button>
          <RulesBanner custom={rules.custom} onChoose={rules.chooseFile} onUseDefault={rules.useDefault} />
        </div>
        {form.result && <Verdict result={form.result} />}
      </div>
    </div>
  )
}
