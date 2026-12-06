// TC-005 (R-002): the draft's classification line, under Text, in the spec's words.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClassificationLine } from './ClassificationLine'

describe('ClassificationLine', () => {
  it.each([
    ['waiting', 'Waiting to classify. You can edit and keep this draft meanwhile.'],
    ['classifying', 'Claude is classifying this image…'],
    ['content', 'Claude classified this as content.'],
    ['recipe', 'Claude classified this as a recipe: steps to reach an outcome.'],
    ['prompt-set', 'Claude classified this as a prompt set.'],
  ] as const)('%s reads as a status line', (classification, sentence) => {
    expect(renderToStaticMarkup(<ClassificationLine classification={classification} onRetry={() => undefined} />)).toBe(`<p role="status" class="hint">${sentence}</p>`)
  })

  // TC-015 (R-007; prototype v1 variant A): Retry sits on the Not classified line, and only there.
  it('not classified is an alert with Retry, since the user may want to act on it', () => {
    expect(renderToStaticMarkup(<ClassificationLine classification="not-classified" onRetry={() => undefined} />)).toBe(
      '<p role="alert">Not classified: Claude couldn&#x27;t classify this image. Retry, or keep it as a plain note. <button type="button" class="link">Retry</button></p>',
    )
  })

  it.each(['waiting', 'classifying', 'content', 'recipe', 'prompt-set'] as const)('a %s draft offers no Retry', (classification) => {
    expect(renderToStaticMarkup(<ClassificationLine classification={classification} onRetry={() => undefined} />)).not.toContain('Retry</button>')
  })

  it('a draft from before classification shows nothing', () => {
    expect(renderToStaticMarkup(<ClassificationLine classification={undefined} onRetry={() => undefined} />)).toBe('')
  })
})
