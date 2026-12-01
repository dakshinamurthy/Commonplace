import { useState } from 'react'
import { type Note, saveFindings } from '../../notes'
import { classify, type Classification } from '../../rules'
import { logFailure } from '../logFailure'
import { emptyClaim, findingsFromForm, formFromFindings, type FormValues } from './findingsForm'
import { type useRules } from './useRules'

const FAILED = 'Something went wrong, so nothing was changed. Please try again.'

type ClaimField = 'text' | 'timestamp' | 'status'

function withClaimChanged(claims: FormValues['claims'], index: number, field: ClaimField, value: string): FormValues['claims'] {
  return claims.map((claim, at) => (at === index ? { ...claim, [field]: value } : claim))
}

// The Worth watching? form for one note: what was typed, and Classify, which saves the findings on
// the note and then applies the rules to the saved copy. A refusal from `notes` is shown and
// nothing is classified, so a verdict always matches what is stored. The rules are read first, on
// every click; when they are not usable the panel shows why and no verdict, not even the last one (D-22).
export function useWorthWatching(note: Note, rules: Pick<ReturnType<typeof useRules>, 'current'>, onSaved: (saved: Note) => void) {
  const [values, setValues] = useState<FormValues>(() => formFromFindings(note.findings))
  const [result, setResult] = useState<Classification>()
  const [error, setError] = useState<string>()
  const [storageFull, setStorageFull] = useState(false)

  function setField<K extends keyof FormValues>(field: K, value: FormValues[K]): void {
    setValues((current) => ({ ...current, [field]: value }))
  }

  const changeClaim = (index: number, field: ClaimField, value: string) => setField('claims', withClaimChanged(values.claims, index, field, value))
  const addClaim = () => setField('claims', [...values.claims, emptyClaim()])
  const removeClaim = (index: number) => setField('claims', values.claims.filter((_, at) => at !== index))

  async function run(): Promise<void> {
    setError(undefined)
    setStorageFull(false)
    const current = await rules.current()
    if (!current) return setResult(undefined)
    try {
      const saved = await saveFindings(note.id, findingsFromForm(values))
      if (!saved.ok) return refuse(saved)
      onSaved(saved.note)
      if (saved.note.findings) setResult(classify(current, saved.note.findings))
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
