import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Runs Claude Code headless and resolves with what it printed. The tests point
// COMMONPLACE_CLAUDE at a stand-in script so they never spend a real run. `watch` sees each line as
// it is printed; if it throws, Claude Code is stopped at once and the call fails with that error.
export type Watch = (line: string) => void
export type Claude = (args: string[], watch?: Watch) => Promise<string>

const TEN_MINUTES = 10 * 60 * 1000

// Each call starts in a fresh, empty folder of its own (technical-design.md D-23, security F-1): no
// project's CLAUDE.md, settings or files sit near it. The folder is removed when the call ends.
// `timeout` is a parameter so the limit can be tested without waiting ten minutes.
export function claudeCli(timeout = TEN_MINUTES): Claude {
  // A path (tests' stand-in) is made absolute, since the call runs in another folder; a bare name
  // is found on PATH.
  const named = process.env.COMMONPLACE_CLAUDE
  const command = named?.includes('/') ? resolve(named) : (named ?? 'claude')
  return async (args, watch) => {
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-claude-'))
    try {
      return await run(command, args, { cwd, watch, timeout })
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }
}

interface RunOptions {
  cwd: string
  watch?: Watch
  timeout: number
}

function run(command: string, args: string[], { cwd, watch, timeout }: RunOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    // stderr is not read, so it is not piped: a full pipe would stall Claude Code (review R-10).
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    let stopped: unknown
    const stop = (error: Error) => {
      stopped ??= error
      child.kill('SIGKILL')
    }
    const timer = setTimeout(() => stop(new Error('claude took longer than the time limit')), timeout)
    child.stdout.on('data', (chunk: Buffer) => {
      const lineStart = out.lastIndexOf('\n') + 1 // complete lines before it were already watched
      out += chunk.toString()
      if (!watch || stopped) return
      try {
        for (const line of out.slice(lineStart, out.lastIndexOf('\n') + 1).split('\n')) if (line) watch(line)
      } catch (error) {
        stop(error instanceof Error ? error : new Error(String(error)))
      }
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (stopped) reject(stopped)
      else if (code === 0) resolve(out)
      else reject(new Error(`claude exited with ${code}`))
    })
  })
}

// `claude -p --output-format json` prints one object; with --json-schema the answer is in
// `structured_output`, otherwise in `result`. Anything else is undefined.
export function readAnswer(printed: string): { structured?: unknown; text: string } | undefined {
  try {
    const body: unknown = JSON.parse(printed)
    if (typeof body !== 'object' || body === null) return undefined
    const { structured_output: structured, result } = body as Record<string, unknown>
    return { structured: structured ?? parseJson(result), text: typeof result === 'string' ? result : '' }
  } catch {
    return undefined
  }
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

type StreamEvent = Record<string, unknown>
const CHROME = 'mcp__claude-in-chrome__'

// A step's answer from `--output-format stream-json --verbose`. The first event lists the tools the
// session was given after --disallowedTools; any Chrome tool the pipe's kind doesn't allow (one an
// extension update added, say) fails the step, since an unlisted tool is not refused (review R-3).
// No tool list, an error result or an empty answer fail it too (R-7): nothing is assumed.
export function readStepAnswer(printed: string, allowed: string[]): string {
  const events = printed.split('\n').flatMap(parseEvent)
  const init = events.find(isInit)
  if (!init) throw new Error("couldn't check the browser tools")
  checkTools(init, allowed)
  const result = [...events].reverse().find((event) => event.type === 'result')
  const text = typeof result?.result === 'string' ? result.result.trim() : ''
  if (!result || result.is_error === true || !text) throw new Error('no answer from this step')
  return text
}

// The same check while the step runs: Claude Code is stopped as soon as the tool list shows a tool
// it shouldn't have, before it can call one (re-review of R-3). readStepAnswer still checks the end.
export function watchStepTools(allowed: string[]): Watch {
  return (line) => {
    const init = parseEvent(line).find(isInit)
    if (init) checkTools(init, allowed)
  }
}

function isInit(event: StreamEvent): boolean {
  return event.type === 'system' && event.subtype === 'init' && Array.isArray(event.tools)
}

function checkTools(init: StreamEvent, allowed: string[]): void {
  const tools = init.tools as unknown[]
  const offered = tools.filter((tool): tool is string => typeof tool === 'string' && tool.startsWith(CHROME))
  const extra = offered.filter((tool) => !allowed.includes(tool))
  if (extra.length > 0) throw new Error(`Claude in Chrome offers tools this step isn't allowed: ${extra.map((tool) => tool.slice(CHROME.length)).join(', ')}`)
}

function parseEvent(line: string): StreamEvent[] {
  const body = parseJson(line)
  return typeof body === 'object' && body !== null ? [body as StreamEvent] : []
}
