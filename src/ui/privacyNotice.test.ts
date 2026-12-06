// TC-008 (R-010): the privacy line says what classification sends, and that the image never goes.
import { expect, it } from 'vitest'
import { PRIVACY_NOTICE } from './privacyNotice'

it('says the text, never the image, goes to Claude to classify it and suggest a title and tags, from any screenshot', () => {
  expect(PRIVACY_NOTICE).toContain(
    'to send the text read from a screenshot (never the image), including one from Folder watch, to Claude, through your claude command, to classify it and suggest a title and tags,',
  )
})
