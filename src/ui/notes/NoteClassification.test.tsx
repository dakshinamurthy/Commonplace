// TC-012 (R-100) and TC-SEC-12 (GD-028): a kept note says what Claude classified it as, and a note
// kept as prompts shows its prompt blocks.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NoteClassification } from './NoteClassification'

describe('NoteClassification', () => {
  it.each([
    ['recipe', 'Classified as a recipe'],
    ['content', 'Classified as content'],
    ['prompt-set', 'Classified as a prompt set'],
    ['not-classified', 'Not classified'],
  ] as const)('%s reads "%s"', (classification, line) => {
    expect(renderToStaticMarkup(<NoteClassification classification={classification} prompts={undefined} />)).toBe(`<p class="hint">${line}</p>`)
  })

  it('a note from before classification shows no line', () => {
    expect(renderToStaticMarkup(<NoteClassification classification={undefined} prompts={undefined} />)).toBe('')
  })

  it('a note kept as prompts shows each prompt with Copy, as text', () => {
    const html = renderToStaticMarkup(<NoteClassification classification="prompt-set" prompts={['Plan Monday', '<script>alert(1)</script>']} />)
    expect(html).toContain('aria-label="Copy prompt 2"')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})
