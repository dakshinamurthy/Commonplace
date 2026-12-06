// The store's `claude` spawn (T-005: TC-SEC-06, TC-013's run failures; D-32, security F-8, F-9).
// Every run is the stand-in e2e/fixtures/fake-claude.mjs, never the real CLI.
import { afterEach, expect, test, vi } from 'vitest'
import { ClaudeFailure, claudeCli } from './claude.ts'
import { classifyArgs } from './classifyAnswer.ts'

const ARGS = classifyArgs('0123456789abcdef')
const wrapped = (text: string) => `<UNTRUSTED_TEXT_0123456789abcdef>\n${text}\n</UNTRUSTED_TEXT_0123456789abcdef>`

afterEach(() => vi.unstubAllEnvs())

function standIn(mode?: string) {
  vi.stubEnv('COMMONPLACE_CLAUDE', 'e2e/fixtures/fake-claude.mjs')
  if (mode) vi.stubEnv('FAKE_CLAUDE_MODE', mode)
  return claudeCli()
}

async function failureOf(run: Promise<string>): Promise<ClaudeFailure> {
  const failure = await run.then(() => undefined, (error: unknown) => error)
  expect(failure).toBeInstanceOf(ClaudeFailure)
  return failure as ClaudeFailure
}

test('a missing binary fails with reason missing', async () => {
  vi.stubEnv('COMMONPLACE_CLAUDE', 'e2e/fixtures/no-such-claude')
  expect(await failureOf(claudeCli()(ARGS, wrapped('Hello'), { timeoutMs: 5_000 }))).toMatchObject({ reason: 'missing' })
})

// TC-SEC-07 (F-9): the error carries a reason and exit code, never what the run printed to stderr.
test('a non-zero exit fails with reason exit and its code, and no stderr in the message', async () => {
  const failure = await failureOf(standIn()(ARGS, wrapped('FAKEFAIL SECRET-OCR-7'), { timeoutMs: 5_000 }))
  expect(failure).toMatchObject({ reason: 'exit', exitCode: 1 })
  expect(`${failure.message} ${String(failure.stack)}`).not.toContain('SECRET-OCR-7')
})

// TC-SEC-06 (F-8 part 1): SIGTERM alone would leave this child running and stall the queue.
test('a run that ignores SIGTERM is ended by SIGKILL at its time limit', async () => {
  const started = Date.now()
  expect(await failureOf(standIn('ignore-sigterm')(ARGS, wrapped('Hello'), { timeoutMs: 300 }))).toMatchObject({ reason: 'timeout' })
  expect(Date.now() - started).toBeLessThan(3_000)
})

test('an aborted signal ends a hanging run by SIGKILL, as a timeout', async () => {
  const controller = new AbortController()
  const run = standIn('hang')(ARGS, wrapped('Hello'), { timeoutMs: 30_000, signal: controller.signal })
  setTimeout(() => controller.abort(), 100)
  expect(await failureOf(run)).toMatchObject({ reason: 'timeout' })
})

// TC-SEC-06 (F-8 part 2): the stand-in exits before reading stdin. Security reproduced the crash
// with a 4 KB write 5 ms later; a 1 MB write overflows the pipe so the EPIPE comes every time. It
// must not be an uncaught error that ends the store's process.
test('a run that exits at once, before its stdin is written, fails without crashing the process', async () => {
  const uncaught = vi.fn()
  process.on('uncaughtException', uncaught)
  try {
    const claude = standIn('exit-now')
    for (let round = 0; round < 20; round++) {
      const failure = await failureOf(claude(ARGS, wrapped('x'.repeat(1024 * 1024)), { timeoutMs: 5_000 }))
      expect(failure.reason).toBe('exit')
    }
    expect(uncaught).not.toHaveBeenCalled()
  } finally {
    process.off('uncaughtException', uncaught)
  }
})

test('output over 1 MB fails with reason too-long', async () => {
  expect(await failureOf(standIn('flood')(ARGS, wrapped('Hello'), { timeoutMs: 5_000 }))).toMatchObject({ reason: 'too-long' })
})
