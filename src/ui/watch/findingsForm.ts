import type { Findings } from '../../notes'

export type ClaimValues = { text: string; timestamp: string; status: string }

// What the reviewer has typed, all as strings. `notes` checks the result before anything is stored.
export type FormValues = {
  goal: string
  reviewed: string
  segmentStart: string
  segmentEnd: string
  referenceUrl: string
  referenceSupports: string
  addedValue: string // '' means not rated
  offGoal: boolean
  claims: ClaimValues[]
}

export function emptyForm(): FormValues {
  return {
    goal: '',
    reviewed: 'metadata',
    segmentStart: '',
    segmentEnd: '',
    referenceUrl: '',
    referenceSupports: '',
    addedValue: '',
    offGoal: false,
    claims: [],
  }
}

export function emptyClaim(): ClaimValues {
  return { text: '', timestamp: '', status: 'unverified' }
}

export function formFromFindings(findings: Findings | undefined): FormValues {
  if (!findings) return emptyForm()
  const segment = findings.segment ?? { start: '', end: '' }
  const reference = findings.reference ?? { url: '', supports: '' }
  return {
    goal: findings.goal,
    reviewed: findings.reviewed,
    segmentStart: segment.start,
    segmentEnd: segment.end,
    referenceUrl: reference.url,
    referenceSupports: reference.supports,
    addedValue: findings.addedValue ?? '',
    offGoal: findings.offGoal,
    claims: findings.claims.map((claim) => ({ ...claim })),
  }
}

// The typed values as findings. A segment or reference with both boxes blank is left out, and a
// claim row with nothing in it is dropped; a half-filled one is kept so `notes` refuses it with
// a message. The values are not trusted to be valid enums: `saveFindings` checks them.
export function findingsFromForm(values: FormValues): Findings {
  const segment = { start: values.segmentStart.trim(), end: values.segmentEnd.trim() }
  const reference = { url: values.referenceUrl.trim(), supports: values.referenceSupports.trim() }
  return {
    goal: values.goal,
    reviewed: values.reviewed as Findings['reviewed'],
    ...(segment.start || segment.end ? { segment } : {}),
    ...(reference.url || reference.supports ? { reference } : {}),
    ...(values.addedValue ? { addedValue: values.addedValue as 'low' | 'high' } : {}),
    offGoal: values.offGoal,
    claims: values.claims
      .filter((claim) => claim.text.trim() || claim.timestamp.trim())
      .map((claim) => ({ text: claim.text, timestamp: claim.timestamp.trim(), status: claim.status as Findings['claims'][number]['status'] })),
  }
}
