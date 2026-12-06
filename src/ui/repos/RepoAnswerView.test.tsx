import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Citation, RepoAnswer } from '../../repos/answer'
import { PRIVACY_NOTICE } from '../privacyNotice'
import { RepoAnswerView } from './RepoAnswerView'

const found: Citation = { file: 'src/retry.ts', lines: '1-6', found: true, code: 'export async function withRetry(send) {' }
const missing: Citation = { file: 'src/nowhere.ts', lines: '1', found: false, code: '' }
const step = (cite: Citation, what = 'Tries send().') => ({ module: 'retry', function: 'withRetry()', what, next: '', loopsBackTo: 0, cite })
const view = (answer: RepoAnswer, question = 'How does it retry?') => renderToStaticMarkup(<RepoAnswerView question={question} answer={answer} />)

const NOTICE = 'AI-generated from retrieved chunks; verify before running anything'

describe('RepoAnswerView', () => {
  // TC-SEC-010, TC-SEC-AI-010 (security F-12, GD-019): the notice shows with a trace and with sources.
  it('shows the AI-generated notice with every answer', () => {
    expect(view({ summary: 'One wrapper.', steps: [step(found)], sources: [] })).toContain(NOTICE)
    expect(view({ summary: 'MIT.', steps: [], sources: [found] })).toContain(NOTICE)
    expect(view({ summary: 'Not in this repo.', steps: [], sources: [] })).toContain(NOTICE)
  })

  // Design: `found: false` means the citation is outside the chunks Claude was given.
  it('labels a citation outside the chunks given', () => {
    const html = view({ summary: 'x', steps: [step(missing)], sources: [] })
    expect(html).toContain('src/nowhere.ts:1 (not in the chunks given)')
    expect(html).not.toContain('(not in repo)')
    expect(view({ summary: 'x', steps: [], sources: [missing] })).toContain('src/nowhere.ts:1 (not in the chunks given)')
  })

  // TC-046 (R-013, ADR 0006): markup from Claude or the repo is shown as text, never run.
  it('renders markup in the question, summary, step and citation as text', () => {
    const hostile = '<img src=x onerror=alert(1)><script>alert(2)</script>'
    const cite = { ...found, file: hostile, code: hostile }
    const html = view({ summary: hostile, steps: [{ ...step(cite, hostile), module: hostile, function: hostile, next: hostile }], sources: [] }, hostile)
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;')
  })
})

// TC-049 (R-101): the privacy notice says what of a repo goes to Claude.
describe('privacy notice', () => {
  it('names the chunks of the repo sent to Claude', () => {
    expect(PRIVACY_NOTICE).toContain('with the chunks of the repo picked for it')
  })
})
