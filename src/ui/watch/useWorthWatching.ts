import { useState } from 'react'
import { type Note, saveFindings } from '../../notes'
import { classify, type Classification } from '../../rules'
import { logFailure } from '../logFailure'
import { emptyClaim, findingsFromForm, formFromFindings, type FormValues } from './findingsForm'
import { type RulesState } from './useRules'

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

// The Worth watching? form for one note: what was typed, and Classify, which saves the findings on
// the note and then applies the rules to the saved copy. A refusal from `notes` is shown and
// nothing is classified, so a verdict always matches what is stored.
export function useWorthWatching(note: Note, rules: RulesState, onSaved: (saved: Note) => void) {
  const [values, setValues] = useState<FormValues>(() => formFromFindings(note.findings))
  const [result, setResult] = useState<Classification>()
  const [error, setError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)

  function setField<K extends keyof FormValues>(field: K, value: FormValues[K]): void {
    setValues((current) => ({ ...current, [field]: value }))
  }

  function changeClaim(index: number, field: 'text' | 'timestamp' | 'status', value: string): void {
    setField('claims', values.claims.map((claim, at) => (at === index ? { ...claim, [field]: value } : claim)))
  }

  const addClaim = () => setField('claims', [...values.claims, emptyClaim()])
  const removeClaim = (index: number) => setField('claims', values.claims.filter((_, at) => at !== index))

  async function run(): Promise<void> {
    if (rules.status !== 'ready') return
    setError(undefined)
    setStorageFull(false)
    try {
      const saved = await saveFindings(note.id, findingsFromForm(values))
      if (!saved.ok) return refuse(saved)
      onSaved(saved.note)
      if (saved.note.findings) setResult(classify(rules.rules, saved.note.findings))
    } catch (failure) {
      logFailure('Could not save the findings.', failure)
      setError(FAILED)
    }
  }

  function refuse(refusal: { reason: string; message: string }): void {
    setResult(undefined)
    if (refusal.reason === 'storage-full') setStorageFull(true)
    else setError(refusal.message)
  }

  return { values, setField, changeClaim, addClaim, removeClaim, result, error, storageFull, run }
}
