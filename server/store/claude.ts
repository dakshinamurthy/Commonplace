import { type ChildProcess, spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve as resolvePath } from 'node:path'

// Runs Claude Code headless (`claude -p`) and resolves with what it printed. What Claude reads goes
// in on stdin, never as an argument. Tests point COMMONPLACE_CLAUDE at a stand-in script, or pass
// their own Claude, so they never spend a real run.
// `cwd` is the folder the run starts in (an empty one per classification, D-32); `timeoutMs` ends it,
// and so does `signal` (the queue's own timer).
export type ClaudeOptions = { cwd?: string; timeoutMs?: number; signal?: AbortSignal }
export type Claude = (args: string[], input: string, options?: ClaudeOptions) => Promise<string>

// Why a run gave no answer. The message names only this and the exit code: Claude's stderr may
// repeat the text it was sent, so it never leaves this module (D-32, security F-9).
export type ClaudeFailureReason = 'missing' | 'exit' | 'timeout' | 'too-long'
export class ClaudeFailure extends Error {
  readonly reason: ClaudeFailureReason
  readonly exitCode: number | null

  constructor(reason: ClaudeFailureReason, exitCode: number | null = null) {
    super(`claude gave no answer: ${reason}${exitCode === null ? '' : ` (exit ${exitCode})`}`)
    this.reason = reason
    this.exitCode = exitCode
  }
}

const TWO_MINUTES = 2 * 60 * 1000
const MAX_OUTPUT = 1024 * 1024

export function claudeCli(): Claude {
  return (args, input, options = {}) =>
    new Promise((resolve, reject) => {
      // A configured path is taken from where the store started, since the run itself starts elsewhere.
      const command = process.env.COMMONPLACE_CLAUDE ? resolvePath(process.env.COMMONPLACE_CLAUDE) : 'claude'
      // Run outside any project, so no project CLAUDE.md or settings reach the run (review F3).
      const child = spawn(command, args, { cwd: options.cwd ?? tmpdir(), stdio: ['pipe', 'pipe', 'ignore'] })
      const limit = limitRun(child, options)
      let out = ''
      child.stdout.on('data', (chunk: Buffer) => {
        out += chunk.toString()
        if (out.length > MAX_OUTPUT) limit.end('too-long')
      })
      child.on('error', (error: NodeJS.ErrnoException) => {
        limit.settle()
        reject(new ClaudeFailure(error.code === 'ENOENT' ? 'missing' : 'exit'))
      })
      child.on('close', (code) => {
        const failure = limit.settle()
        if (failure) return reject(failure)
        if (code === 0) return resolve(out)
        reject(new ClaudeFailure('exit', code))
      })
      // A child that exits before reading its stdin makes this write fail with EPIPE; unhandled, that
      // ends the store's process (F-8). The run's own outcome arrives on `close`, so it is reported there.
      child.stdin.on('error', () => undefined)
      child.stdin.end(input)
    })
}

// Ends the run at its time limit, when `signal` aborts, or when `end` is called. SIGKILL, since a
// child that ignores SIGTERM would hold the queue forever (D-32, F-8). `settle` stops the timer and
// says why the run was ended, if it was.
function limitRun(child: ChildProcess, options: ClaudeOptions) {
  let failure: ClaudeFailure | undefined
  const end = (reason: ClaudeFailureReason) => {
    failure ??= new ClaudeFailure(reason)
    child.kill('SIGKILL')
  }
  const onAbort = () => end('timeout')
  const timer = setTimeout(onAbort, options.timeoutMs ?? TWO_MINUTES)
  options.signal?.addEventListener('abort', onAbort, { once: true })
  if (options.signal?.aborted) onAbort()
  const settle = () => {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
    return failure
  }
  return { end, settle }
}
