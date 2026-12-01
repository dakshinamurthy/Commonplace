import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ESLint } from 'eslint'

// TC-035: the linter enforces the readable-code limits (D-25, templates/readable-code.md §1) and
// CI runs every check. Fixtures are built here as text and linted with the project's own config.
const eslint = new ESLint({ cwd: process.cwd() })

async function rulesFiredBy(code: string, filePath = 'src/ui/fixture.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error')
}

const statements = (count: number): string => Array.from({ length: count }, (_, i) => `  total += ${i}`).join('\n')

describe('TC-035 readable-code limits', () => {
  it('accepts code inside every limit', async () => {
    const code = `export function add(a: number, b: number): number {\n  return a + b\n}\n`
    expect(await rulesFiredBy(code)).toEqual([])
  })

  it('rejects a 41-line function (max-lines-per-function)', async () => {
    const code = `export function long(): number {\n  let total = 0\n${statements(37)}\n  return total\n}\n`
    expect(code.trimEnd().split('\n')).toHaveLength(41)
    expect(await rulesFiredBy(code)).toEqual(['max-lines-per-function'])
  })

  it('accepts a 40-line function', async () => {
    const code = `export function long(): number {\n  let total = 0\n${statements(36)}\n  return total\n}\n`
    expect(code.trimEnd().split('\n')).toHaveLength(40)
    expect(await rulesFiredBy(code)).toEqual([])
  })

  it('rejects a 301-line file (max-lines)', async () => {
    const code = Array.from({ length: 301 }, (_, i) => `export const value${i} = ${i}`).join('\n')
    expect(await rulesFiredBy(code)).toEqual(['max-lines'])
  })

  it('rejects nesting depth 4 (max-depth)', async () => {
    const code = [
      'export function deep(a: boolean, b: boolean, c: boolean, d: boolean): number {',
      '  if (a) {',
      '    if (b) {',
      '      if (c) {',
      '        if (d) return 1',
      '      }',
      '    }',
      '  }',
      '  return 0',
      '}',
    ].join('\n')
    expect(await rulesFiredBy(code)).toEqual(['max-depth'])
  })

  it('rejects complexity 11 (complexity)', async () => {
    const branches = Array.from({ length: 10 }, (_, i) => `  if (n === ${i}) return ${i}`).join('\n')
    const code = `export function branchy(n: number): number {\n${branches}\n  return -1\n}\n`
    expect(await rulesFiredBy(code)).toEqual(['complexity'])
  })

  it('rejects 5 parameters (max-params)', async () => {
    const code = 'export function many(a: number, b: number, c: number, d: number, e: number): number {\n  return a + b + c + d + e\n}\n'
    expect(await rulesFiredBy(code)).toEqual(['max-params'])
  })

  it('rejects console.log but allows console.error (no-console, M-14)', async () => {
    expect(await rulesFiredBy("console.log('x')\n")).toEqual(['no-console'])
    expect(await rulesFiredBy("console.error('x')\n")).toEqual([])
  })

  it('exempts test files from the size limits', async () => {
    const code = Array.from({ length: 301 }, (_, i) => `export const value${i} = ${i}`).join('\n')
    expect(await rulesFiredBy(code, 'src/ui/fixture.test.ts')).toEqual([])
  })
})

const readWorkflow = (): string => readFileSync('.github/workflows/ci.yml', 'utf8')

function workflowCommands(workflow: string): string[] {
  return workflow
    .split('\n')
    .map((line) => /^\s*(?:- )?run:\s*(.+)$/.exec(line)?.[1]?.trim())
    .filter((command): command is string => Boolean(command))
}

describe('TC-035 CI workflow', () => {
  it('runs install, lint, type check, unit tests, audit and the preview E2E suite, in that order', () => {
    const commands = workflowCommands(readWorkflow())
    const expected = [
      'npm ci',
      'npm run lint',
      'npm run typecheck',
      'npm test',
      'npm audit --audit-level=high',
      'npx playwright test --project=preview',
    ]
    const positions = expected.map((command) => commands.findIndex((run) => run.startsWith(command)))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('runs on every push and pull request', () => {
    const workflow = readWorkflow()
    expect(workflow).toMatch(/^on:\s*\n\s+push:/m)
    expect(workflow).toMatch(/^\s+pull_request:/m)
  })
})
