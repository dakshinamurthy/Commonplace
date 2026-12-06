// The one Claude runner (pdf-ingest D-17, security F-3): every run, classification and Ask alike, is
// locked down and starts in a fresh empty folder removed afterwards. The stand-in
// e2e/fixtures/fake-claude.mjs logs the argv, stdin and folder it was really spawned with.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { claudeCli, lockedDown } from './claude.ts'
import { classifyArgs } from './classifyAnswer.ts'

type Logged = { argv: string[]; stdin: string; cwd: string; files: string[] }

const LOCK = ['--tools', '', '--strict-mcp-config', '--safe-mode', '--setting-sources', '', '--permission-mode', 'dontAsk', '--disable-slash-commands', '--no-session-persistence']
let folder: string
let log: string
const saved = { claude: process.env.COMMONPLACE_CLAUDE, log: process.env.COMMONPLACE_CLAUDE_LOG }

const logged = (): Logged[] => readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Logged)

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'commonplace-claude-test-'))
  log = join(folder, 'claude.log')
  process.env.COMMONPLACE_CLAUDE = new URL('../../e2e/fixtures/fake-claude.mjs', import.meta.url).pathname
  process.env.COMMONPLACE_CLAUDE_LOG = log
})
afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
  for (const [key, value] of [['COMMONPLACE_CLAUDE', saved.claude], ['COMMONPLACE_CLAUDE_LOG', saved.log]] as const) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

// TC-SEC-008, TC-SEC-AI-011, TC-045
test('a classification runs locked down, in a fresh empty folder that is gone afterwards', async () => {
  await claudeCli()(classifyArgs('0123456789abcdef'), 'Release notes')
  const [run] = logged()
  for (const flag of LOCK) expect(run!.argv).toContain(flag)
  expect(lockedDown(['-p']).slice(1)).toEqual(LOCK)
  expect(run!.argv.filter((arg) => arg === '--tools')).toHaveLength(1)
  expect(run!.stdin).toBe('Release notes')
  expect(run!.cwd).toContain('commonplace-claude-')
  expect(run!.files).toEqual([])
  expect(existsSync(run!.cwd)).toBe(false)
})

test('each run gets its own folder, and a failed run still removes it', async () => {
  const claude = claudeCli()
  await claude(['-p'], 'one')
  await expect(claude(['-p'], 'FAKE_CLAUDE_FAIL')).rejects.toThrow('exit 1')
  const [first, second] = logged()
  expect(first!.cwd).not.toBe(second!.cwd)
  expect(existsSync(second!.cwd)).toBe(false)
})
