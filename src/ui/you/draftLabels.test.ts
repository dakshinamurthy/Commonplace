// TC-006 (R-002): what a draft's row in the list says about its classification.
import { describe, expect, it } from 'vitest'
import { classificationLabel } from './draftLabels'

describe('classificationLabel', () => {
  it.each([
    ['waiting', 'Waiting to classify…'],
    ['classifying', 'Classifying…'],
    ['content', 'Content'],
    ['recipe', 'Recipe'],
    ['prompt-set', 'Prompt set'],
    ['not-classified', 'Not classified'],
  ] as const)('%s → %s', (classification, label) => {
    expect(classificationLabel(classification)).toBe(label)
  })

  it('a draft from before classification has no label', () => {
    expect(classificationLabel(undefined)).toBeUndefined()
  })
})
