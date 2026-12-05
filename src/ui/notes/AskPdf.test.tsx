import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Part } from '../../pdf'
import { AskedView } from './AskPdf'

const parts: Part[] = [
  { headings: ['1 Introduction'], text: 'Breeding birds.' },
  { headings: ['3 Results'], text: '| Lapwing | 28 |' },
  { headings: ['4 Discussion'], text: 'Lapwing were concentrated at Long Meadow.' },
]

// TC-031: the Ask card's result in each state, as text (R-009, R-009a, security F-10).
describe('AskedView', () => {
  it('says no part matches, and cites nothing', () => {
    const html = renderToStaticMarkup(<AskedView asked={{ status: 'answered', result: { kind: 'no-match' } }} parts={parts} />)
    expect(html).toContain('>No part of this PDF matches your question</p>')
    expect(html).not.toContain('From:')
  })

  it("labels an answer as Claude's, says how many parts were sent, and links the cited one", () => {
    const result = { kind: 'answered' as const, answer: 'At Long Meadow.', parts: [2], sent: [2, 1, 0] }
    const html = renderToStaticMarkup(<AskedView asked={{ status: 'answered', result }} parts={parts} />)
    expect(html).toContain('aria-label="Claude&#x27;s answer"')
    expect(html).toContain('At Long Meadow.')
    expect(html).toContain('Claude&#x27;s answer, from your PDF&#x27;s parts; check the parts')
    expect(html).toContain('Sent 3 parts')
    expect(html).toContain('>4 Discussion</button>')
  })

  it('says "Sent 1 part" for one', () => {
    const html = renderToStaticMarkup(<AskedView asked={{ status: 'answered', result: { kind: 'answered', answer: 'x', parts: [], sent: [2] } }} parts={parts} />)
    expect(html).toContain('Sent 1 part<')
  })

  it('says Claude could not answer', () => {
    expect(renderToStaticMarkup(<AskedView asked={{ status: 'error' }} parts={parts} />)).toContain('Claude could not answer. Please try again.')
  })

  // GD-015, render half: a hostile answer is shown as text, with no script, link or image.
  it('renders a hostile answer as text', () => {
    const answer = '<script>alert(1)</script> [x](javascript:alert(1)) ![p](http://evil.example/p.png)'
    const html = renderToStaticMarkup(<AskedView asked={{ status: 'answered', result: { kind: 'answered', answer, parts: [2], sent: [2] } }} parts={parts} />)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toMatch(/<script|<a |<img/)
  })
})
