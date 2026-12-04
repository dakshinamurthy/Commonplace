import { describe, expect, it } from 'vitest'
import type { Note } from '../notes'
import { findDuplicateLink } from './duplicateLink'

const note = (id: string, urls: string[]): Note => ({ id, title: id, text: '', tags: [], urls, capturedAt: '2026-12-03T09:00:00.000Z', updatedAt: '2026-12-03T09:00:00.000Z', read: true })
const NOTES = [note('Colab launcher', ['https://github.com/alesha-pro/tools']), note('Plans', ['https://one.google.com/about/google-ai-plans/'])]

// TC-013 (URL notes R-011, D-7): a draft whose link a kept note already has is flagged.
describe('TC-013 findDuplicateLink', () => {
  it('finds the note with the same link', () => {
    expect(findDuplicateLink(['https://github.com/alesha-pro/tools'], NOTES)?.title).toBe('Colab launcher')
  })

  it('treats the same address written differently as the same link', () => {
    expect(findDuplicateLink(['HTTPS://GitHub.com/alesha-pro/tools'], NOTES)?.title).toBe('Colab launcher')
  })

  it('finds nothing for a different link, a path that only starts the same, or no links', () => {
    expect(findDuplicateLink(['https://github.com/alesha-pro/other'], NOTES)).toBeUndefined()
    expect(findDuplicateLink(['https://github.com/alesha-pro/tools/tree/main'], NOTES)).toBeUndefined()
    expect(findDuplicateLink([], NOTES)).toBeUndefined()
    expect(findDuplicateLink(['not a link'], NOTES)).toBeUndefined()
  })
})
