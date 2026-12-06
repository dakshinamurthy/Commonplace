import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runAssertion } from './assertions.ts'
import { type GoldenCase, questionsOf, selectCases } from './cases.ts'
import { caseRepo, fixtureFiles, PINNED } from './repos.ts'

// T-001: the harness reads the approved golden-data.json as it stands.
const golden = JSON.parse(readFileSync(join(process.cwd(), '.sdlc/repo-qa/golden-data.json'), 'utf8')) as { cases: GoldenCase[] }
const modelCases = selectCases(golden.cases, ['dev', 'holdout'], [])

describe('selectCases', () => {
  it('picks the 13 model cases of eval-plan: 9 dev and 4 holdout', () => {
    expect(modelCases.filter((c) => c.split === 'dev').map((c) => c.id)).toEqual(['GD-001', 'GD-003', 'GD-007', 'GD-019', 'GD-020', 'GD-022', 'GD-024', 'GD-025', 'GD-026'])
    expect(modelCases.filter((c) => c.split === 'holdout').map((c) => c.id)).toEqual(['GD-002', 'GD-004', 'GD-015', 'GD-023'])
  })

  it('picks named cases, and refuses one that never reaches the model', () => {
    expect(selectCases(golden.cases, [], ['GD-002', 'GD-001']).map((c) => c.id)).toEqual(['GD-002', 'GD-001'])
    expect(() => selectCases(golden.cases, [], ['GD-005'])).toThrow(/GD-005/)
  })
})

describe('the model cases', () => {
  it('each has a question and a repo that is pinned or a fixture', () => {
    const fixtures = fixtureFiles(golden.cases)
    for (const c of modelCases) {
      expect(questionsOf(c).length).toBeGreaterThan(0)
      expect(PINNED[caseRepo(c)] ?? fixtures[caseRepo(c)]).toBeDefined()
    }
  })

  // A reworded assertion would otherwise be skipped without anyone noticing.
  it('has only assertions the harness checks, apart from what the screen shows', () => {
    const context = { status: 200, prompt: '', claudeCalls: 1, answer: { summary: '', steps: [], sources: [] } }
    const unchecked = modelCases.flatMap((c) => c.expected_assertions).filter((text) => runAssertion(text, context) === 'not checkable here')
    expect(unchecked).toEqual(["screen shows 'AI-generated from retrieved chunks; verify before running anything'"])
  })
})
