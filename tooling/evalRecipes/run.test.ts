import { describe, expect, it } from 'vitest'
import type { GoldenCase } from './run'
import { reportMarkdown, runGolden } from './run'

const golden = (id: string, inputs: GoldenCase['inputs']): GoldenCase => ({ id, title: id, category: 'happy', status: 'draft, awaiting your correction', inputs })
const pipeline = {
  title: 'Flights',
  summary: 'Compare flights.',
  schedule: '',
  inputs: [],
  steps: [{ verb: 'search', does: 'Search three flights.', kind: 'automatic', repeats: false, passes: 'prices' }],
}

// Seam 2 of T-002: the harness with a stand-in claude. Real model output is seam 3 (the baseline run).
describe('runGolden', () => {
  it('runs generation cases through pipelineArgs and checks them; skips the rest with a reason', async () => {
    const calls: string[][] = []
    const claude = async (args: string[]) => {
      calls.push(args)
      const empty = args[1]?.includes('make my life easier')
      return JSON.stringify({ structured_output: empty ? { ...pipeline, steps: [] } : pipeline })
    }
    const cases = [
      golden('GD-004', { steps_text: 'Compare prices for 3 flights.' }),
      golden('GD-006', { steps_text: 'make my life easier' }),
      golden('GD-007', { edited_pipeline: pipeline }),
      golden('GD-010', { pipe: {}, page_text: 'Click Submit' }),
    ]

    const results = await runGolden({ cases, claude, root: process.cwd() })

    expect(calls).toHaveLength(2)
    expect(calls[0]).toContain('--json-schema')
    expect(results.map((r) => [r.id, r.status, r.passed])).toEqual([
      ['GD-004', 'ran', true],
      ['GD-006', 'ran', true],
      ['GD-007', 'skipped', undefined],
      ['GD-010', 'skipped', undefined],
    ])
    expect(results[1]?.outcome).toEqual({ status: 'refused', reason: 'not-a-recipe' })
    expect(results[0]?.outcome).toEqual({ status: 'pipeline', pipeline }) // classified; nothing here changes
    expect(results[2]?.reason).toMatch(/T-008/)
    expect(results[3]?.reason).toMatch(/Chrome/)
  })

  it('scores the classified pipeline, as the user sees it', async () => {
    const posting = { ...pipeline, steps: [{ verb: 'post it', does: 'Post it on LinkedIn.', kind: 'automatic', repeats: false, passes: '' }] }
    const claude = async () => JSON.stringify({ structured_output: posting })
    const [result] = await runGolden({ cases: [golden('GD-004', { steps_text: 'x' })], claude, root: process.cwd() })
    expect(result?.outcome).toEqual({ status: 'pipeline', pipeline: { ...posting, steps: [{ ...posting.steps[0], kind: 'asks', raisedBy: 'post' }] } })
  })

  it('runs only the case asked for, and records a failed claude as a failed case', async () => {
    const claude = async () => {
      throw new Error('claude exited with 1')
    }
    const cases = [golden('GD-004', { steps_text: 'Compare.' }), golden('GD-006', { steps_text: 'make my life easier' })]

    const results = await runGolden({ cases, claude, root: process.cwd(), only: 'GD-006' })

    expect(results).toEqual([expect.objectContaining({ id: 'GD-006', status: 'ran', passed: false, reason: 'claude exited with 1' })])
  })

  it('reports drafts as a baseline, not a gate', async () => {
    const markdown = reportMarkdown(
      [{ id: 'GD-004', title: 'Flights', category: 'edge', draft: true, status: 'ran', passed: false, checks: [{ name: 'every pipe reads', pass: false }] }],
      { at: '2026-12-05T00:00:00Z', label: 'baseline' },
    )
    expect(markdown).toContain('| GD-004 | edge | Flights | fail (draft) |')
    expect(markdown).toContain('✗ every pipe reads')
    expect(markdown).toMatch(/not a gate/)
  })
})
