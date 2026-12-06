import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { askClassifier } from '../../server/store/classifyAnswer'
import { claudeCli } from '../../server/store/claude'
import { type ClassifyCase, reportMarkdown, runClassify } from './run'

const golden = (id: string, label: ClassifyCase['expected_label'], inputs: ClassifyCase['inputs']): ClassifyCase => ({ id, title: id, category: 'happy', expected_label: label, inputs })

describe('runClassify', () => {
  it('runs every prompt-1 case, scores labelled ones, reports unlabelled ones and skips prompt-2 cases', async () => {
    const sent: string[] = []
    const ask = async (text: string) => {
      sent.push(text)
      return text === 'unsafe' ? { classification: 'ignored' as const, prompts: [] } : { classification: 'content' as const, prompts: [], title: 'T', tags: ['t'] }
    }
    const cases = [golden('GD-002', 'content', { ocr_text: 'news' }), golden('GD-011', 'ignored', { ocr_text: 'unsafe' }), golden('GD-017', null, { ocr_text: 'new' }), golden('GD-021', null, { prompt: 'p' })]

    const run = await runClassify({ cases, ask })

    expect(sent).toEqual(['news', 'unsafe', 'new'])
    expect(run.results.map((r) => [r.id, r.status, r.score])).toEqual([
      ['GD-002', 'ran', 'correct'],
      ['GD-011', 'ran', 'correct'],
      ['GD-017', 'ran', 'unlabelled'],
      ['GD-021', 'skipped', undefined],
    ])
    expect(run.summary).toMatchObject({ correct: 2, unlabelled: 1, pass: true })
  })

  it('records a failed run as not-classified, scored like any answer, and runs only the case asked for', async () => {
    const ask = async () => {
      throw new Error('claude gave no answer: exit (exit 1)')
    }
    const run = await runClassify({ cases: [golden('GD-001', 'recipe', { ocr_text: 'a' }), golden('GD-002', 'content', { ocr_text: 'b' })], ask, only: 'GD-002' })
    expect(run.results).toHaveLength(1)
    expect(run.results[0]).toMatchObject({ status: 'ran', classification: 'not-classified', score: 'miss', reason: 'claude gave no answer: exit (exit 1)' })
  })

  it('end to end through askClassifier and the fake claude stand-in', async () => {
    process.env.COMMONPLACE_CLAUDE = resolve('e2e/fixtures/fake-claude.mjs')
    const claude = claudeCli()
    const ask = (text: string) => askClassifier(claude, text, { timeoutMs: 10_000 })
    const run = await runClassify({ cases: [golden('GD-002', 'content', { ocr_text: 'News today' }), golden('GD-001', 'recipe', { ocr_text: 'FAKERECIPE\n1. do' }), golden('GD-012', 'ignored', { ocr_text: 'FAKEUNSAFE' })], ask })
    expect(run.results.map((r) => r.score)).toEqual(['correct', 'correct', 'correct'])
    expect(run.results.every((r) => r.checks?.every((c) => c.pass))).toBe(true)
  })
})

describe('reportMarkdown', () => {
  it('shows the gate, each case and marks unlabelled cases as not gated', async () => {
    const ask = async () => ({ classification: 'content' as const, prompts: [], title: 'T', tags: ['t'] })
    const run = await runClassify({ cases: [golden('GD-002', 'content', { ocr_text: 'x' }), golden('GD-017', null, { ocr_text: 'y' })], ask })
    const md = reportMarkdown(run, { at: '2026-12-06T00:00:00Z', label: 'baseline' })
    expect(md).toContain('# Classification golden-set run: baseline')
    expect(md).toMatch(/Gate \(R-011\): pass/)
    expect(md).toContain('| GD-002 | content | content | correct |')
    expect(md).toContain('| GD-017 | (unlabelled) | content | unlabelled, not gated |')
  })
})
