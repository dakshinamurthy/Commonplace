import { describe, expect, it } from 'vitest'
import type { Findings } from '../../notes'
import { emptyForm, findingsFromForm, formFromFindings } from './findingsForm'

const FINDINGS: Findings = {
  goal: 'learn agent loops',
  reviewed: 'transcript',
  segment: { start: '10:38', end: '16:40' },
  reference: { url: 'https://example.com/guide', supports: 'the loop diagram' },
  addedValue: 'low',
  offGoal: true,
  claims: [{ text: '10x faster', timestamp: '12:01', status: 'unverified' }],
}

// TC-028 / TC-005: what the reviewer types in the form becomes findings, and back.
describe('the findings form', () => {
  it('turns saved findings into form values and back to the same findings', () => {
    expect(findingsFromForm(formFromFindings(FINDINGS))).toEqual(FINDINGS)
  })

  it('starts empty: nothing reviewed beyond metadata, no segment, reference or claims', () => {
    expect(findingsFromForm(emptyForm())).toEqual({ goal: '', reviewed: 'metadata', offGoal: false, claims: [] })
  })

  it('leaves out a segment or reference whose boxes are both blank', () => {
    const form = { ...formFromFindings(FINDINGS), segmentStart: ' ', segmentEnd: '', referenceUrl: '', referenceSupports: '' }

    const findings = findingsFromForm(form)

    expect(findings.segment).toBeUndefined()
    expect(findings.reference).toBeUndefined()
  })

  it('keeps a half-filled segment so `notes` can refuse it with a message', () => {
    const form = { ...emptyForm(), segmentStart: '10:38' }

    expect(findingsFromForm(form).segment).toEqual({ start: '10:38', end: '' })
  })

  it('drops a claim row left entirely blank, and treats "not rated" as no added value', () => {
    const form = { ...formFromFindings(FINDINGS), addedValue: '', claims: [{ text: '', timestamp: ' ', status: 'unverified' }] }

    const findings = findingsFromForm(form)

    expect(findings.claims).toEqual([])
    expect(findings.addedValue).toBeUndefined()
  })
})
